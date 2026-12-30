# Finishing the roadmap: design

## Problem

The README lists eight unfinished areas. Endpoint editing, the settings page, the dashboard search, the monitoring card menu, password reset and the account pages exist as interface only. Webhook notifications do not exist. Checks run one after another from a timer inside the web process, so one slow endpoint delays the rest and a second instance would check everything twice.

## Goal

Every control on screen does what it says, a user hears about an outage through a webhook, and checks run in a queue that can move to a separate worker process. Existing endpoints, accounts and logs keep working after one additive migration.

## Approaches

| Approach | Decision | Reason |
| --- | --- | --- |
| BullMQ queue, one `scan` job finds due endpoints in the database | **Chosen** | One source of truth, nothing to keep in sync on edit, pause or delete |
| A repeating BullMQ job per endpoint | Rejected | Redis and the database can disagree |
| Keep the timer, add a lock | Rejected | Still sequential, no retries for notifications |
| Save deliveries with the check result, then enqueue | **Chosen** | A Redis failure after a check loses no notification |
| Send the webhook straight from the check | Rejected | A slow receiver would hold up checks, a restart would lose the message |
| One build with a role setting | **Chosen** | `pnpm dev` still works alone, production can split web and worker |

## Design

### Data

One migration adds:

- `Endpoint`: `expectedStatus` (default `2xx-3xx`, today's behaviour), `statusChangedAt`, `isSlow`.
- `UserSettings`, one row per user: `defaultInterval` 60, `defaultTimeout` 5000, `autoMonitoring` on, `logRetentionDays` 30, `webhookEnabled` off, `webhookUrl`, `notifyOffline` on, `notifyRecovered` on, `notifySlow` off, `slowThresholdMs` 1000. No row means these defaults, which live in one shared constant.
- `WebhookDelivery`: event, a provider-neutral JSON snapshot, status, attempts, response status, error and times. It survives the deletion of its endpoint.
- `AuthToken`: password reset and email verification tokens, stored as SHA-256 hashes.

### Queue and worker

**Queues.** `api-monitor-checks` runs `scan`, `check` and `cleanup`. `api-monitor-webhooks` runs `webhook`, 100 at once, and `api-monitor-notifications` runs `mail`, so a dead receiver never holds up a mail. Webhooks used to share the mail queue: mails that wait there during an update are still sent, and webhook jobs are dropped because the scan queues their deliveries again. The queues use ioredis. The existing `redis` client stays for rate limits and the check lock, because it fails fast when Redis is down.

**Scan.** Every 5 seconds a job selects endpoints that are due in SQL: not paused, owner active, never checked or last checked at least one interval ago. It adds one `check` job per endpoint with the id `check-<endpoint id>`, so an endpoint is never queued twice. Ten checks run at once. A check job tests again that its endpoint is due, because a manual check may have run in the meantime. Check jobs have a lower priority than the scan, so a long backlog does not stop it.

**Cleanup.** At start and every hour a job deletes logs older than each user's retention, deliveries older than 30 days, expired sessions and expired tokens. It replaces the log retention plugin.

**Roles.** `MONITORING_ROLE` is `all` (default), `web` or `worker`. A worker answers `/api/health` and gives 404 for everything else, static files included. An unknown value stops the start with a clear message.

**Health.** `GET /api/health` is public. It tests the database and Redis for at most 2 seconds each and returns `{ status, role }` with 200 or 503.

**Redis failures.** The process stays up and reconnects by itself, with one log line per minute. Adding a job gives up after 2 seconds, because BullMQ would otherwise wait for the connection without limit.

**Lock.** Each check takes a Redis lock on its endpoint for the timeout plus 15 seconds and releases only its own. A manual check gives 409 when the endpoint is locked and 503 when Redis is unavailable. Check-all runs five endpoints at a time and skips locked ones.

**Limits.** 30 single checks and 6 check-all requests per minute and user. Bulk requests take at most 100 ids. A user can export the logs 5 times per 5 minutes.

### Checks

Checks and webhooks share one outgoing request function. It rejects private addresses, connects to the address it validated, does not follow redirects, and counts the DNS lookup in the timeout. Names are resolved by asking the nameservers directly, so a slow one delays only its own check. Once IPv4 or IPv6 has answered, the other gets 500 ms more. IPv4 comes first, and every returned address has to be public. The hosts file is read only when no nameserver can be reached.

`expectedStatus` is `2xx-3xx`, `2xx` or one exact code from 200 to 599. A mismatch gives offline with `HTTP <code>`.

A changed URL, method or expected status sets the endpoint back to pending. The result of a check that was already running is then thrown away, as it is when the endpoint was deleted. A manual check gives 409 in that case.

### Webhook notifications

| Change | Event |
| --- | --- |
| Pending or online to offline | Offline |
| Offline to online | Recovered |
| Online at or above the threshold, not slow before | Slow |
| Pending to online | None |

Nothing repeats while the state stays the same. `isSlow` is tracked only while the slow event is on, and clears below the threshold or when offline. The first check of a pending endpoint never marks it slow, so a slow endpoint is reported on its second check. An endpoint that recovers slowly sends both events. Downtime runs from the time the endpoint went offline and includes time spent paused.

The endpoint update, the log row and the deliveries are saved in one transaction. Jobs are added after the commit with the delivery id as the job id. The scan adds pending deliveries older than 60 seconds again. A user can have about 50 pending deliveries. Further ones are saved as failed with "Too many notifications are waiting" (checks that finish at the same moment can go slightly over).

Each delivery is a `POST` over https with a 10 second timeout, to the URL that is saved at that moment. It gets five attempts, with waits that start at 10 seconds and double. A longer `Retry-After` on a 429 replaces the wait, up to 15 minutes. Network errors, 408, 429 and 5xx are tried again. Other answers, redirects included, and blocked addresses fail at once. If the webhook was turned off, the delivery fails with "Webhook is turned off". A crash between sending and saving can send a message twice.

**Formats.** Discord gets one embed with mentions off. Slack gets blocks with a text fallback. Everything else gets:

```json
{
  "event": "endpoint.offline",
  "endpoint": { "id": "…", "name": "Production API", "url": "https://api.example.com/health", "method": "GET" },
  "check": { "status": "OFFLINE", "previousStatus": "ONLINE", "statusCode": 503, "responseTime": 120, "error": "The server answered with HTTP 503", "checkedAt": "2026-12-30T10:00:00.000Z" },
  "sentAt": "2026-12-30T10:00:01.000Z"
}
```

`check` also has `downtimeMs` for `endpoint.recovered` when it is known, and `thresholdMs` for `endpoint.slow`. The `test` event has `null` for `endpoint` and `check`.

### Settings page

Three cards load and save real values. Save is off while nothing changed or a value is invalid. "Reset Defaults" fills in the defaults without saving and leaves the webhook URL and its switch as they are. Interval, timeout and auto monitoring are the starting values for new endpoints. Auto monitoring does not stop existing ones, and the text says so.

The test button sends to the URL in the field, saved or not, at most five times a minute. The card lists the last ten deliveries. Retention is 7, 14, 30 or 90 days. "Forever" goes away because the table must stay bounded.

The CSV export streams all logs of the user in batches, newest first, with a UTF-8 BOM. Cells that a spreadsheet could run as a formula start with an apostrophe.

### Endpoints and dashboard

- Adding and editing share one form. An interval, timeout or status code that is not in the lists stays selectable, so editing the name does not change it.
- The name is the main label everywhere, with the URL below it.
- Paused endpoints show "Paused", have their own filter, and no longer count as online or offline.
- The dashboard search becomes a command palette with endpoints and pages, on Ctrl/Cmd+K.
- The card menu has check, details, edit, pause and delete.
- The logs page shows why a check failed and also searches names. Its counters follow the search and the time range, but not the status buttons, because the success rate would otherwise always be 0 or 100%.

### Mail and accounts

Mail needs `SMTP_URL`, `MAIL_FROM` and `APP_URL`. Without all three, development prints the link to the server console, and elsewhere password reset answers 503. The queue holds only the mail type and the user id. The worker creates the token, saves its hash and sends the link, so no token passes through Redis.

**Password reset.** The answer is the same for every address and does not wait for the queue. Limits are 5 per 15 minutes and IP address, and 3 per hour and email address. The address is matched without regard to case. A link works once within 30 minutes. A reset ends all sessions of the user. The token is in the URL fragment, which browsers do not send to servers.

**Verification.** A link is sent on registration and after an email change, and works for 24 hours. It never blocks anything. A new link and a changed address share one limit of 3 per hour and user. Over it, the address is not changed. Registration succeeds when mail or Redis fails afterwards.

**Account pages.** `/account` changes the username and email. `/account/security` changes the password and lists sessions. A new email or password needs the current password, with 5 tries per 5 minutes. Changing the email deletes all open tokens, so a link sent to the old address stops working. Changing the password deletes open password reset tokens and ends the other sessions.

### Admin

`/admin/users` lists users with search and pages, and changes the endpoint limit (0 to 1000) or disables an account. Disabling ends the user's sessions and stops their checks. Admins cannot disable themselves. A limit below current use keeps existing endpoints and blocks new ones. `pnpm admin:grant <username>` creates the first admin.

### Quality

Small screens, empty, loading and error states, theme colours, labels and the README are brought in line. Polling stops while the tab is hidden. Unused files are deleted.

## Decisions on open details

- **TypeScript 7 becomes 6.** `vue-tsc` does not start with TypeScript 7 (tested up to 3.4.5), so `nuxt typecheck` cannot run today. It starts with 6.0.3. The build does not use the compiler.
- BullMQ gets ready ioredis clients instead of a URL, because its ESM build cannot load ioredis itself. ioredis reads the database number from the URL.
- Sessions store the client address from the trusted proxy. Today they store the proxy's own address in production.
- Settings validate the webhook URL twice: https in the shared schema, public host and port on the server.

## User-visible changes

- Online and offline counts leave out paused endpoints.
- Old logs follow each user's retention instead of a fixed 30 days.
- Notifications for endpoints that are offline during the upgrade start with their next change.

## Known costs

- Redis is now needed for scheduled checks. It should run with `maxmemory-policy noeviction`.
- 90 days of logs triple the rows that all-time totals read on each poll.
- Check-all can take minutes for a user with hundreds of slow endpoints.

## Out of scope

Mail alerts, several webhooks per user, POST checks, response body checks, teams, public status pages, account deletion, two-factor sign-in and Docker files.
