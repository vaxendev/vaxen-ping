# VaxenPing without Redis: design

## Problem

VaxenPing will be installed directly on a Windows Server 2022 machine that also runs other programs. No free Redis is fit for production there. The app needs PostgreSQL anyway, so PostgreSQL takes over what Redis does today: scheduled checks, the lock per endpoint, webhook retries, mail jobs and rate limits.

## Goal

One external service, PostgreSQL. Same screens, same API answers, same limits, and no new package.

## Approaches

| Approach | Decision | Reason |
| --- | --- | --- |
| Own small queue on PostgreSQL | **Chosen** | Checks and webhooks already have their rows. Only mail and rate limits need a table |
| pg-boss | Rejected | A second schema with its own migrations, and its bundling into the Nitro build is unproven here |
| graphile-worker | Rejected | Same reasons, and it adds its own job model beside `WebhookDelivery` |
| Memurai | Rejected | A Redis for Windows, but production use needs a paid license |

## Decisions

**Jobs are rows with a lease.** A process claims rows in one statement: select what is due and not leased, lock it with `FOR NO KEY UPDATE SKIP LOCKED`, write the lease, return the rows. The connection is free again before any request goes out. A finished job clears its lease. After a crash the lease runs out and another claim takes the row. The lock is `NO KEY` because plain `FOR UPDATE` would make inserts that refer to the row, such as check logs, wait.

**Checks.** No queue table and no `nextCheckAt`. An endpoint is due when `lastCheckAt + interval` has passed, so an edited interval works at once. `Endpoint` gets `checkLockToken` and `checkLockedUntil`. The lease lasts the timeout of the endpoint plus 15 seconds. The manual check takes the same lease. A result is saved only while the token still matches and the URL, method and expected status are those that were checked. A pause, or a new name, interval or timeout, does not stop the result, as today. If a check ends in an unexpected error, its lease is kept for 5 more seconds, so that a broken endpoint is not claimed in a tight loop. The two columns never appear in an API answer.

**Webhooks.** `WebhookDelivery` is the queue, with new columns `nextAttemptAt` (null means now) and `lockedUntil`. The claim counts the try. The lease is 60 seconds, a request takes at most 10. Five tries, pauses of 10 s x 2^n or a longer `Retry-After`, at most 15 minutes.

**Mail.** New table `MailJob`. Three tries, 10 and 20 seconds apart, five at once, lease of 120 seconds. A send may take 60 seconds in total, then the connection is closed and the try counts as failed. The SMTP limits per step are not enough, because a slow server can stay within each of them and still outlast the lease. Finished and given up jobs are deleted. The job is written in the same transaction as the registration or the new email address.

**The try number is the fence.** Every claim raises `attempts`, and a result is saved only if `attempts` still has the value of that claim. A late worker changes nothing. Because the try is counted before the work starts, a job that crashes the process each time also ends: the claim after the last try marks the delivery as failed or deletes the mail job.

**Results wait for the database.** If a message was sent and the result cannot be saved, the process keeps trying to save it. It also leaves out its own running jobs when it claims, so it does not send the same message twice after an outage.

**Rate limits.** New table `RateLimit`, one upsert per hit, outside any other transaction. The stored key is a SHA-256 hash, because a login name has no maximum length and an index entry does, and so that no names or addresses are stored. If there is no answer within 2 seconds, the request gets the same `503` as today.

**Time.** Every due, lease and window comparison uses `now() AT TIME ZONE 'UTC'` inside the statement, which matches Prisma's columns without a time zone whatever the time zone of the session is. `lastCheckAt` is still written by the app, so the clocks of app and database must roughly agree if they run on two machines.

**One poller.** Checks, webhooks and mail use the same helper. It claims as many jobs as it has free slots. After a full batch it claims again as soon as a slot is free, otherwise it waits 1 second (checks, webhooks) or 2 seconds (mail). A claim that takes longer than 10 seconds counts as failed. If it still succeeds later, its jobs are run, unless the process is stopping. When a claim fails, it logs at most once a minute, waits 5 seconds and goes on. On stop it claims nothing new and waits up to 10 seconds.

**Cleanup** runs at start and every hour in each `all` or `worker` process. Deleting the same old rows twice does no harm. Expired rate limits are added to it.

**Roles** `all`, `web` and `worker` stay. Processes talk only through the database. `/api/health` checks the database only.

**Migration.** One additive migration: nullable columns and two new tables. Nothing is rewritten and no index is added to an existing table. The existing index on `WebhookDelivery (status, createdAt)` already serves the claim: with 200,000 rows and 500 waiting, claiming took under 1 ms, and an extra index made no difference.

## Guarantees

| | Before | After |
| --- | --- | --- |
| Start of a due check | Up to 5 s late plus the queue | Up to 1 s late plus the queue |
| Two checks of one endpoint at once | Prevented by a Redis key | Prevented by the lease, and a late result is dropped |
| Webhook | At least once, up to 5 tries | Same |
| Webhook after a crash | Tried again after about a minute | Same, after the 60 s lease |
| Mail | Lost if Redis was away when it was queued | Saved together with the registration or address change. For a reset request, queued right after it, as before |
| Mail after a crash | Tried again | Same, after the 120 s lease. A second copy is possible |
| Waiting jobs after a restart | Kept if Redis saved its data | Kept in the database |
| Rate limits | Reset if Redis lost its data | Kept in the database |
| Database away | Nothing worked | Same, and everything resumes by itself |
| Redis away | No checks, login returned `503` | Does not apply |

## Upgrade

Stop the old version, run the migration, start the new one. Waiting webhooks are in the database and are sent. Mails still waiting in Redis are lost, so people request them again. A leftover `REDIS_URL` is ignored.

## Not included

- A job list in the interface, priorities, cron expressions, `LISTEN/NOTIFY`.
- The installation on the server, a Windows service and backups.
- Sharing the limit on concurrent password operations between processes. It stays per process.
