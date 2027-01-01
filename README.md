# VaxenPing

VaxenPing is a self-hosted app that checks your HTTP endpoints on a schedule and tells you when one goes down.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dashboard-dark.png">
  <img src="docs/images/dashboard-light.png" alt="The VaxenPing dashboard with endpoint totals, a response time chart, a status chart, the endpoint list and recent activity" width="1440">
</picture>

Each user sees only their own endpoints and logs.

## Features

- **Checks:** `GET` or `HEAD` requests with an interval, a timeout and an expected status for each endpoint. You can also check one endpoint, or all of them, on demand.
- **Alerts:** messages to Discord, Slack or any other https address when an endpoint goes offline, recovers or answers slowly.
- **Dashboard:** endpoint totals, average response time, charts, recent activity and a search for endpoints and pages.
- **Monitoring and history:** a card for each endpoint, and a detail page with recent checks, response times for the last 1 hour, 6 hours, 24 hours or 7 days, and uptime for the last 24 hours, 7 days or 30 days.
- **Logs:** search, status and time filters, pagination, CSV export and a retention you choose.
- **Endpoint management:** add, edit, pause, resume and delete endpoints, one at a time or in bulk, and see how much of your endpoint limit is used.
- **Accounts:** a "remember me" option, changes to your username, email address and password, a list of your sessions where you can sign out the others, and password reset and email verification by mail.
- **Administration:** admins can search users, change their endpoint limit and disable or enable accounts.

## Getting started

### Prerequisites

- Node.js `^22.22.3`, `^24.15.0` or `>=26.0.0`, as the installed Nuxt version requires
- [pnpm](https://pnpm.io/installation) 9 or newer
- A running PostgreSQL server with an empty database

The repository has no Docker files, so you need to provide PostgreSQL yourself.

### 1. Install

```bash
git clone https://github.com/vaxendev/vaxen-ping.git
cd vaxen-ping
pnpm install
```

If pnpm reports that it ignored dependency build scripts, review them with `pnpm approve-builds`.

### 2. Configure the environment

Copy [`.env.example`](.env.example) to `.env`:

```bash
cp .env.example .env
```

In Command Prompt, use `copy .env.example .env`.

Then replace the placeholders in `DATABASE_URL`. That is enough for development.

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `TRUSTED_PROXY_IP` | In production | IP address of the [reverse proxy](#reverse-proxy) in front of the app |
| `BLOCKED_TARGET_IPS` | No | Addresses or CIDR ranges the server must not request, separated by commas. Its own interface addresses are always refused. Add its public address when it runs behind NAT or in a container. An invalid entry, including a trailing comma, stops the start |
| `ALLOWED_OWN_HOSTS` | No | Exact host names of your own public sites on this server that may be monitored, separated by commas, for example `example.com,www.example.com`. Read [Outgoing requests](docs/limits.md#outgoing-requests) first. An invalid entry stops the start |
| `MONITORING_ROLE` | No | `all` (default) runs everything, `web` only serves the app, `worker` only runs the jobs |
| `NUXT_PUBLIC_REGISTRATION_ENABLED` | No | `true` (default) lets anyone register, `false` [closes registration](#registration) |
| `SMTP_URL` | For mail | SMTP server, for example `smtp://USER:PASSWORD@mail.example.com:587` |
| `MAIL_FROM` | For mail | Sender, for example `VaxenPing <monitor@example.com>` |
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

Open <http://localhost:3000>. This is the public landing page. Choose **Log in**, then follow the link to the registration form below the login form and create an account. There is no seed data or default user.

### 5. Make yourself an admin

```bash
pnpm admin:grant <username>
```

This gives an existing account the admin role and reactivates it if it was disabled. The Users page then appears in the menu.

## Running in production

### Reverse proxy

The app has to run behind a reverse proxy that serves it over HTTPS, because the session cookie is marked `Secure`. The proxy must connect from `TRUSTED_PROXY_IP` and set the `X-Real-IP` header to the client's address. Without such a proxy you cannot register or log in, including through `pnpm preview`. If the proxy runs on the same machine, set `HOST=127.0.0.1` so that the app cannot be reached directly.

The landing page at `/` is public.

### Registration

Anyone who can reach the app can register until you close registration. Create your own account first, then set `NUXT_PUBLIC_REGISTRATION_ENABLED=false` and restart the app. You do not need to rebuild it. To add someone later, set it to `true`, restart, let them register, then set it back to `false` and restart again. Anyone can register while it is open.

### Build and start

The built server does not read `.env` by itself, so pass the file or set the variables another way:

```bash
pnpm build
node --env-file=.env .output/server/index.mjs
```

It listens on port 3000 unless `PORT` or `NITRO_PORT` says otherwise. `GET /api/health` tests the database and returns `200` or `503`.

### Windows Server

For a Windows server that already runs other programs there is a package that brings its own Node.js and PostgreSQL. It installs and updates VaxenPing with a double click, makes nightly backups and can go back after a failed update. Build it on Windows x64:

```powershell
pnpm package:server https://ping.example.com --postgres <folder> --vcruntime <folder>
```

The two folders and everything else are described in [deploy/windows/README.md](deploy/windows/README.md).

### Web and worker

By default one process does everything. To keep scheduled checks and notifications out of the web process, run the same build twice:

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
- Both need the same `DATABASE_URL`, and both need `SMTP_URL`, `MAIL_FROM` and `APP_URL`: the web process decides whether mail is available, and the worker sends it. If you use `BLOCKED_TARGET_IPS` or `ALLOWED_OWN_HOSTS`, set it for both, because both send requests.
- With `web` alone no scheduled checks run and no notifications or mail are sent, so at least one `worker` or `all` process has to run. You can run several, because they share the work through the database.
- Each process opens up to 20 PostgreSQL connections, so web and worker together need up to 40.

### Mail

Password reset and email verification need `SMTP_URL`, `MAIL_FROM` and `APP_URL`. In production, if one of them is empty, no mail is sent, and requests for a reset link or a new verification link return `503`. Everything else keeps working. In development, if one of them is empty, the link is printed in the server log instead.

### Updating

> [!WARNING]
> Back up your database before you update. API routes and the database schema may change between versions.

Stop the web and worker processes, back up the database, pull the changes and run:

```bash
pnpm install
pnpm prisma migrate deploy
pnpm build
```

Then start the processes again from the new build. When you update from a version without the settings page, the first start permanently deletes check logs older than 30 days.

When you update from a version that used Redis, stop the old version first, run the migration, then start the new one. Mails that were still waiting in Redis are lost, so request them again, and the rate limits start counting from zero. `REDIS_URL` is no longer needed, and Redis can be removed if nothing else uses it.

## How it works

```mermaid
flowchart TD
    A[Worker looks every second] --> B[Find endpoints that are due]
    B --> C[Reserve them in the database]
    C --> D[Run up to 10 checks at once]
    D --> E[Validate URL and resolved IP addresses]
    E -- Rejected --> H[Offline]
    E -- Allowed --> F[Send GET or HEAD request]
    F -- Expected status --> G[Online]
    F -- Other status, error or timeout --> H
    G --> I[Save endpoint, check log and notifications]
    H --> I
    I --> J[Worker sends the notifications]
```

An endpoint is due when its interval has passed since the last check, it is not paused and its owner's account is active. A check starts at most about 1 second later than its interval, or later still when many checks are waiting.

Checks, notifications and mails wait as rows in PostgreSQL. The workers that take them are started by [`server/plugins/monitoring.ts`](server/plugins/monitoring.ts). A worker reserves a row for a limited time, which keeps two checks of one endpoint from running at the same time. If the process crashes, the reservation ends and the job is taken again.

Manual checks run at once in the process that received the request, with the same code and the same reservation. Open pages with endpoint or log data refresh every 5 seconds while they are visible.

### Expected status

An endpoint expects `2xx or 3xx` unless you choose `2xx` or one exact status code. Redirects are not followed, so the status of the redirect itself counts. Changing the URL, method or expected status sets the endpoint back to pending.

### Alerts

Turn on the webhook on the Settings page, enter an https address and choose the events:

| Event | When it is sent |
| --- | --- |
| Endpoint offline | A check fails and the endpoint was not offline before |
| Endpoint recovered | An offline endpoint answers as expected again |
| High response time | An online endpoint reaches your threshold, except on its first check. Sent again only after it was faster or offline in between |

Nothing repeats while the state stays the same. Changing the URL, method or expected status of an offline endpoint resets it, so no "recovered" message follows.

Discord and Slack webhook addresses get a formatted message, and every other address gets JSON. Failed deliveries are tried again. See [Webhooks](docs/api.md#webhooks) for the JSON format and the retry rules, and [Routes](docs/api.md#routes) for the HTTP API.

## Security and limits

- Passwords are hashed with argon2id. The database stores only hashes of session and mail link tokens.
- Checks and webhooks reach only public addresses on ports 80 and 443, and never the server's own addresses, so the app cannot be used to probe your internal network. This also means that it cannot monitor private or local services, or sites on its own address unless you list them in `ALLOWED_OWN_HOSTS`. Webhooks never reach the server's own addresses.
- Each user can add 10 endpoints unless an admin changes the limit. Login, registration, manual checks and exports are rate limited.
- Check logs are kept for 30 days unless you choose 7, 14 or 90 days on the Settings page.

All values are in [docs/limits.md](docs/limits.md).

## Development

### Tech stack

| Layer | Technology |
| --- | --- |
| App framework | Nuxt 4, Vue 3, TypeScript |
| Interface | Nuxt UI 4, Tailwind CSS 4, Chart.js with vue-chartjs |
| Server | Nitro (part of Nuxt), undici for outgoing requests, Zod for validation |
| Database, jobs and rate limits | PostgreSQL through Prisma 7 |
| Mail | nodemailer |
| Password hashing | argon2 |

### Scripts

| Command | What it does |
| --- | --- |
| `pnpm dev` | Starts the development server |
| `pnpm build` | Builds the app for production |
| `pnpm preview` | Serves the production build locally |
| `pnpm generate` | Runs Nuxt static generation. The app needs its server, so use `build` instead |
| `pnpm test` | Runs the unit tests |
| `pnpm test:db` | Runs the database tests against `TEST_DATABASE_URL`. The name of that database must end in `_test`, and its data is deleted |
| `pnpm typecheck` | Checks the types |
| `pnpm admin:grant <username>` | Makes an account an admin and reactivates it |
| `pnpm package:server <origin> --postgres <folder> --vcruntime <folder>` | Builds the [Windows Server package](deploy/windows/README.md) |
| `pnpm prisma generate` | Regenerates the Prisma client. Needed only after changing the schema, because the client is committed |

`pnpm install` also runs `nuxt prepare` through the `postinstall` script.

### Project structure

```text
vaxen-ping/
├── app/                  Client application
│   ├── components/       UI components grouped by feature
│   ├── composables/      Data fetching, auth state, filters and polling
│   ├── layouts/          App and auth layouts
│   ├── middleware/       Page guards for users, guests and admins
│   ├── pages/            Routes, including the landing page
│   └── utils/            Form options, formatting and other helpers
├── deploy/               Package for Windows Server
├── docs/                 API and limits reference
├── prisma/               Database schema and migrations
├── scripts/              Command to appoint an admin
├── server/
│   ├── api/              API routes
│   ├── generated/prisma/ Generated Prisma client
│   ├── plugins/          Starts the workers for the chosen role
│   ├── queues/           Statements that claim and finish checks, webhooks and mails
│   ├── services/         Checks, webhooks, cleanup and log statistics
│   ├── utils/            Sessions, rate limits, URL validation, mail and the database client
│   └── workers/          Workers and their jobs
├── shared/               Validation schemas and settings shared by client and server
└── tests/                Node.js tests
```

The [Prisma schema](prisma/schema.prisma) has nine models: `User`, `Session`, `AuthToken`, `UserSettings`, `Endpoint`, `CheckLog`, `WebhookDelivery`, `MailJob` and `RateLimit`. Deleting a user removes everything that belongs to them, and deleting an endpoint removes its logs.

## License

Released under the [MIT License](LICENSE).
