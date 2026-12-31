# API Monitor

![Status: in development](https://img.shields.io/badge/status-in_development-orange)
![Nuxt 4](https://img.shields.io/badge/Nuxt-4-00DC82?logo=nuxt&logoColor=white)
![Vue 3](https://img.shields.io/badge/Vue-3-4FC08D?logo=vuedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)
![Prisma 7](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-database-4169E1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-queue_and_limits-FF4438?logo=redis&logoColor=white)

API Monitor is a self-hosted web app that checks whether your HTTP and HTTPS endpoints are up. You register, add the URLs you care about, and the server requests each one on its own interval. Every check records online/offline, the HTTP status code and the response time. The results appear on a dashboard, and a webhook can tell you when an endpoint goes down or comes back. Each user sees only their own endpoints and logs.

> [!WARNING]
> **This project is under active development and is not ready for production.** API routes and the database schema may change between versions. Back up your database before you update.

## Contents

- [Features](#features)
- [Project status](#project-status)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Running in production](#running-in-production)
- [Scripts](#scripts)
- [How monitoring works](#how-monitoring-works)
- [Webhooks](#webhooks)
- [API](#api)
- [Project structure](#project-structure)
- [Security and limits](#security-and-limits)
- [Roadmap](#roadmap)
- [License](#license)

## Features

- **Accounts:** register, log in with a "remember me" option, change your username, email address and password, and sign out other sessions. Password reset and email verification work by mail.
- **Endpoint management:** add and edit endpoints, choose the HTTP status you expect, and pause, resume or delete them one at a time or in bulk, with an indicator showing how much of your endpoint limit is used.
- **Automatic checks:** each endpoint has its own interval and timeout. You can also check one endpoint, or all of them, on demand.
- **Webhook notifications:** messages to Discord, Slack or any other https address when an endpoint goes offline, recovers or answers slowly.
- **Dashboard:** endpoint totals, average response time, a response time chart, a status chart, recent activity and a search for endpoints and pages.
- **Monitoring view:** a card per endpoint, plus a detail page with response times, recent checks and uptime history for the last 24 hours, 7 days or 30 days.
- **Logs:** check history with search, status and time filters, pagination, CSV export and a retention you choose.
- **Administration:** admins can search users, change their endpoint limit and disable or enable accounts.

## Project status

| Area | Status | Notes |
| --- | --- | --- |
| Accounts, sessions and account pages | Working | |
| Adding, editing, pausing, resuming and deleting endpoints | Working | |
| Scheduled and manual checks | Working | Run in a queue, in the web process or in a separate worker |
| Dashboard, monitoring and logs pages | Working | |
| Settings and webhook notifications | Working | |
| Password reset and email verification | Working | Need an [SMTP server](#mail) outside development |
| User administration | Working | The first admin is set [from the command line](#5-make-yourself-an-admin) |

## Tech stack

| Layer | Technology |
| --- | --- |
| App framework | Nuxt 4, Vue 3, TypeScript |
| Interface | Nuxt UI 4, Tailwind CSS 4, Chart.js with vue-chartjs |
| Server | Nitro (part of Nuxt), undici for outgoing checks, Zod for validation |
| Database | PostgreSQL through Prisma 7 |
| Queue | BullMQ with ioredis |
| Rate limits and check locks | Redis |
| Mail | nodemailer |
| Password hashing | argon2 |

## Getting started

### Prerequisites

- Node.js `^22.22.3`, `^24.15.0` or `>=26.0.0` (required by the installed Nuxt version)
- [pnpm](https://pnpm.io/installation)
- A running PostgreSQL server with an empty database
- A running Redis server

The repository has no Docker files, so you need to provide PostgreSQL and Redis yourself.

### 1. Install

```bash
git clone https://github.com/vaxendev/api-monitor.git
cd api-monitor
pnpm install
```

If pnpm reports that it ignored dependency build scripts, review them with `pnpm approve-builds`.

### 2. Configure the environment

Copy [`.env.example`](.env.example) to `.env` in the project root and replace the placeholders in `DATABASE_URL` and `REDIS_URL`:

```bash
cp .env.example .env
```

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `REDIS_URL` | Yes | Redis connection string. Without Redis no scheduled checks run, and login and registration return `503` |
| `TRUSTED_PROXY_IP` | Outside development | IP address of the reverse proxy in front of the app |
| `MONITORING_ROLE` | No | `all` (default) runs everything, `web` only serves the app, `worker` only runs the jobs |
| `SMTP_URL` | For mail | SMTP server, for example `smtp://USER:PASSWORD@mail.example.com:587` |
| `MAIL_FROM` | For mail | Sender, for example `API Monitor <monitor@example.com>` |
| `APP_URL` | For mail | Public address of the app, used for the links in mails |

`.env` is ignored by Git. Do not commit it.

### 3. Create the database tables

```bash
pnpm prisma migrate deploy
```

### 4. Run

```bash
pnpm dev
```

Open <http://localhost:3000/register> and create an account. There is no seed data or default user.

### 5. Make yourself an admin

```bash
pnpm admin:grant <username>
```

This gives an existing account the admin role and reactivates it if it was disabled. The Users page then appears in the menu.

## Running in production

The app has to run behind a reverse proxy that serves it over HTTPS, because the session cookie is marked `Secure`. The proxy must connect from `TRUSTED_PROXY_IP` and set the `X-Real-IP` header to the client's address. Without such a proxy you cannot register or log in, including through `pnpm preview`.

Build the app and start the server. The built server does not read `.env` by itself, so pass the file or set the variables another way:

```bash
pnpm build
node --env-file=.env .output/server/index.mjs
```

It listens on port 3000 unless `PORT` or `NITRO_PORT` says otherwise. `GET /api/health` tests the database and Redis and returns `200` or `503`.

### Web and worker

By default one process does everything. To keep checks and notifications out of the web process, run the same build twice:

```bash
MONITORING_ROLE=web PORT=3000 node --env-file=.env .output/server/index.mjs
MONITORING_ROLE=worker PORT=3001 node --env-file=.env .output/server/index.mjs
```

In PowerShell, start each one in its own window:

```powershell
$env:MONITORING_ROLE='web'; $env:PORT='3000'; node --env-file=.env .output/server/index.mjs
$env:MONITORING_ROLE='worker'; $env:PORT='3001'; node --env-file=.env .output/server/index.mjs
```

- The worker needs its own port. It answers only `/api/health`.
- Both need the same `DATABASE_URL` and `REDIS_URL`, and both need `SMTP_URL`, `MAIL_FROM` and `APP_URL`: the web process decides whether mail is available, and the worker sends it.
- With `web` alone no scheduled checks run and no notifications or mail are sent, so at least one `worker` or `all` process has to run. You can run several, because they share the queue.
- Each process opens up to 20 PostgreSQL connections, so web and worker together need up to 40.

### Redis

The queue needs a Redis server that never removes keys by itself. Set this in its configuration:

```text
maxmemory-policy noeviction
```

### Mail

Password reset and email verification need `SMTP_URL`, `MAIL_FROM` and `APP_URL`. If one of them is empty, no mail is sent and those requests return `503`. Everything else keeps working. In development without these variables, the link is printed in the server log instead.

### Updating

Stop the web and worker processes, back up the database, pull the changes and run:

```bash
pnpm install
pnpm prisma migrate deploy
pnpm build
```

Then start both processes again from the new build. When you update from a version without the settings page, the first start permanently deletes check logs older than 30 days.

## Scripts

| Command | What it does |
| --- | --- |
| `pnpm dev` | Starts the development server |
| `pnpm build` | Builds the app for production |
| `pnpm preview` | Serves the production build locally |
| `pnpm generate` | Runs Nuxt static generation. The app needs its server, so use `build` instead |
| `pnpm test` | Runs the unit tests |
| `pnpm typecheck` | Checks the types |
| `pnpm admin:grant <username>` | Makes an account an admin and reactivates it |
| `pnpm prisma generate` | Regenerates the Prisma client. Needed only after changing the schema, because the client is committed |

`pnpm install` also runs `nuxt prepare` through the `postinstall` script.

## How monitoring works

```mermaid
flowchart TD
    A[Scan job runs every 5 seconds] --> B[Find endpoints that are due]
    B --> C[Queue one check per endpoint]
    C --> D[Worker runs up to 10 checks at once]
    D --> E[Validate URL and resolved IP addresses]
    E -- Rejected --> H[Offline]
    E -- Allowed --> F[Send GET or HEAD request]
    F -- Expected status --> G[Online]
    F -- Other status, error or timeout --> H
    G --> I[Save endpoint, check log and notifications]
    H --> I
    I --> J[Queue the notifications]
```

An endpoint is due when its interval has passed since the last check, it is not paused and its owner's account is active. Because the scan runs every 5 seconds, a check can start about 5 seconds later than its interval, or later still when many checks are waiting.

The jobs are [BullMQ](https://docs.bullmq.io/) queues in Redis, started by [`server/plugins/monitoring.ts`](server/plugins/monitoring.ts). An endpoint is never in the queue twice, and a lock in Redis keeps two checks of one endpoint from running at the same time.

An endpoint expects `2xx or 3xx` unless you choose `2xx` or one exact status code. Redirects are not followed, so the status of the redirect itself counts. Changing the URL, method or expected status sets the endpoint back to pending.

Manual checks use the same code path, and open pages refresh their data every 5 seconds.

## Webhooks

Turn on the webhook on the Settings page, enter an https address and choose the events:

| Event | When it is sent |
| --- | --- |
| Endpoint offline | A check fails and the endpoint was not offline before |
| Endpoint recovered | An offline endpoint answers as expected again |
| High response time | An online endpoint reaches your threshold. Sent again only after it was faster or offline in between |

Nothing repeats while the state stays the same. Changing the URL, method or expected status of an offline endpoint resets it, so no "recovered" message follows.

Discord and Slack webhook addresses get a formatted message. Every other address gets a `POST` with this JSON:

```json
{
  "event": "endpoint.recovered",
  "endpoint": {
    "id": "0b8f7c52-3f0e-4a55-9d0c-6a3f1f2f9f11",
    "name": "Example API",
    "url": "https://api.example.com/health",
    "method": "GET"
  },
  "check": {
    "status": "ONLINE",
    "previousStatus": "OFFLINE",
    "statusCode": 200,
    "responseTime": 184,
    "error": null,
    "checkedAt": "2026-12-30T10:15:00.000Z",
    "downtimeMs": 300000
  },
  "sentAt": "2026-12-30T10:15:01.000Z"
}
```

- `event` is `endpoint.offline`, `endpoint.recovered`, `endpoint.slow` or `test`.
- `downtimeMs` is only sent with `endpoint.recovered`, and `thresholdMs` only with `endpoint.slow`.
- `statusCode` and `responseTime` can be `null`. `error` is a short text for failed checks and otherwise `null`.
- For `test`, `endpoint` and `check` are `null`.

Any `2xx` answer within 10 seconds counts as delivered. Network errors and the answers `408`, `429` and `5xx` are tried again, up to five attempts with growing pauses that start at 10 seconds. A `429` answer with a `Retry-After` header delays the next try by that time, up to 15 minutes. Other answers, redirects included, fail at once. The Settings page lists the last ten deliveries.

If a process crashes at the wrong moment, a message can arrive twice.

## API

All routes require a valid session cookie, except `/api/health` and the register, login, logout, forgot password, reset password and verify email routes. The `/api/admin` routes also require the admin role.

| Method | Route | Description |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Create an account |
| `POST` | `/api/auth/login` | Log in and set the session cookie |
| `POST` | `/api/auth/logout` | End the current session |
| `GET` | `/api/auth/session` | Get the current user and session |
| `POST` | `/api/auth/forgot-password` | Send a password reset link |
| `POST` | `/api/auth/reset-password` | Set a new password with the token from the link |
| `POST` | `/api/auth/verify-email` | Verify an email address with the token from the link |
| `PATCH` | `/api/account` | Change your username or email address |
| `POST` | `/api/account/password` | Change your password |
| `POST` | `/api/account/verification` | Send the verification link again |
| `GET` | `/api/account/sessions` | List your sessions |
| `DELETE` | `/api/account/sessions` | Sign out all other sessions |
| `DELETE` | `/api/account/sessions/:id` | Sign out one session |
| `GET` | `/api/endpoints` | List your endpoints |
| `POST` | `/api/endpoints` | Add an endpoint |
| `GET` | `/api/endpoints/:id` | Get one endpoint |
| `PATCH` | `/api/endpoints/:id` | Update an endpoint |
| `DELETE` | `/api/endpoints/:id` | Delete an endpoint and its logs |
| `PATCH` | `/api/endpoints/bulk` | Pause or resume several endpoints |
| `DELETE` | `/api/endpoints/bulk` | Delete several endpoints |
| `POST` | `/api/endpoints/:id/check` | Check one endpoint now |
| `GET` | `/api/endpoints/:id/logs` | List the logs of one endpoint, with pagination and a status filter |
| `GET` | `/api/endpoints/:id/stats` | Uptime and response time figures for one endpoint |
| `POST` | `/api/check` | Check all your active endpoints now |
| `GET` | `/api/logs` | List your logs, with pagination, filters and search |
| `GET` | `/api/logs/summary` | Totals, recent logs and 24-hour uptime for each endpoint |
| `GET` | `/api/logs/series` | Response time chart data |
| `GET` | `/api/logs/export` | Download your logs as CSV |
| `DELETE` | `/api/logs` | Delete all your logs |
| `GET` | `/api/settings` | Get your settings |
| `PATCH` | `/api/settings` | Update your settings |
| `POST` | `/api/settings/webhook/test` | Send a test message |
| `GET` | `/api/settings/webhook/deliveries` | List the last ten webhook deliveries |
| `GET` | `/api/admin/users` | List users, with pagination and search |
| `PATCH` | `/api/admin/users/:id` | Change an endpoint limit, or disable or enable an account |
| `GET` | `/api/health` | State of the database and Redis |

## Project structure

```text
api-monitor/
├── app/                  Client application
│   ├── components/       UI components grouped by feature
│   ├── composables/      Data fetching, auth state, filters and polling
│   ├── layouts/          App and auth layouts
│   ├── middleware/       Page guards for users, guests and admins
│   ├── utils/            Form options, formatting and other helpers
│   └── pages/            Routes
├── prisma/               Database schema and migrations
├── scripts/              Command to appoint an admin
├── server/
│   ├── api/              API routes
│   ├── generated/prisma/ Generated Prisma client
│   ├── plugins/          Starts the workers for the chosen role
│   ├── queues/           Check and notification queues
│   ├── services/         Checks, webhooks, cleanup and log statistics
│   ├── utils/            Sessions, rate limits, URL validation, mail, database and Redis clients
│   └── workers/          Queue workers and their jobs
├── shared/               Validation schemas and settings shared by client and server
└── tests/                Node.js tests
```

The [Prisma schema](prisma/schema.prisma) has seven models: `User`, `Session`, `AuthToken`, `UserSettings`, `Endpoint`, `CheckLog` and `WebhookDelivery`. Deleting a user removes everything that belongs to them, and deleting an endpoint removes its logs.

## Security and limits

**Accounts**

- Passwords are hashed with argon2id.
- The session token is random. The database stores only its SHA-256 hash, and the browser receives it in an `httpOnly`, `SameSite=Lax` cookie.
- A session lasts up to 24 hours, or 30 days with "remember me".
- A password reset link works once within 30 minutes, a verification link once within 24 hours. The database stores only the SHA-256 hash of their tokens.
- Changing the password signs out all other sessions, and resetting it signs out all of them.

**Outgoing requests**

- Only `http` and `https` URLs on ports 80 and 443 are requested. Webhooks must use `https`.
- Hosts that resolve to private, loopback or other non-public IP addresses are rejected, and the request goes to the address that was checked.
- Host names are resolved by asking the system's nameservers directly, so entries in the hosts file are ignored unless no nameserver can be reached.

**Limits**

| Limit | Value |
| --- | --- |
| Endpoints per user | 10 by default, 0 to 1,000 set by an admin |
| Endpoints per bulk request | 100 |
| Check interval | 5 to 86,400 seconds (the form offers 30 seconds to 30 minutes) |
| Request timeout | 1,000 to 30,000 ms |
| Login attempts | 20 per 5 minutes per IP address, 5 per 5 minutes per username |
| Registration attempts | 3 per 15 minutes per IP address |
| Password reset requests | 5 per 15 minutes per IP address, 3 per hour per email address |
| Setting a new password with a reset link | 10 per 15 minutes per IP address |
| Email verification attempts | 20 per 15 minutes per IP address |
| Current password attempts in the account pages | 5 per 5 minutes per user |
| Verification emails, including email address changes | 3 per hour per user |
| Manual checks | 30 per minute per user for one endpoint, 6 per minute per user for all |
| Webhook tests | 5 per minute per user |
| Waiting webhook deliveries | 50 per user, further ones are marked as failed |
| Log exports | 5 per 5 minutes per user |
| Concurrent password operations | 4 per process |

Check logs are kept for 7, 14, 30 or 90 days, as chosen on the Settings page (30 by default), and webhook deliveries for 30 days. The worker deletes older ones when it starts and then every hour.

## Roadmap

Everything that was on the roadmap is built:

- [x] Endpoint editing and the "Expected status" setting
- [x] Settings page with webhook notifications, log retention, CSV export and clearing logs
- [x] Dashboard search and monitoring card menu
- [x] Password reset emails and email verification
- [x] Account, session and user administration pages
- [x] Queue-based scheduling with an optional separate worker

## License

Released under the [MIT License](LICENSE).
