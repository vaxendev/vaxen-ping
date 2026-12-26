# API Monitor

![Status: in development](https://img.shields.io/badge/status-in_development-orange)
![Nuxt 4](https://img.shields.io/badge/Nuxt-4-00DC82?logo=nuxt&logoColor=white)
![Vue 3](https://img.shields.io/badge/Vue-3-4FC08D?logo=vuedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)
![Prisma 7](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-database-4169E1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-rate_limiting-FF4438?logo=redis&logoColor=white)

API Monitor is a self-hosted web app that checks whether your HTTP and HTTPS endpoints are up. You register, add the URLs you care about, and the server requests each one on its own interval. Every check records online/offline, the HTTP status code and the response time, and the results appear on a dashboard. Each user sees only their own endpoints and logs.

> [!WARNING]
> **This project is under active development and is not ready for production.**
> Some screens are not connected to the server yet, and features, API routes and the database schema may change without notice. See [Project status](#project-status) for what works today.

## Contents

- [Features](#features)
- [Project status](#project-status)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Scripts](#scripts)
- [How monitoring works](#how-monitoring-works)
- [API](#api)
- [Project structure](#project-structure)
- [Security and limits](#security-and-limits)
- [Roadmap](#roadmap)
- [License](#license)

## Features

- **Accounts:** register, log in and log out, with a "remember me" option.
- **Endpoint management:** add endpoints, then pause, resume or delete them one at a time or in bulk, with an indicator showing how much of your endpoint limit is used.
- **Automatic checks:** each endpoint has its own interval and timeout. You can also check one endpoint, or all of them, on demand.
- **Dashboard:** endpoint totals, average response time, a response time chart, a status chart and recent activity.
- **Monitoring view:** a card per endpoint, plus a detail page with response times, recent checks and uptime history for the last 24 hours, 7 days or 30 days.
- **Logs:** check history with search, status and time filters, and pagination.

## Project status

| Area | Status | Notes |
| --- | --- | --- |
| Accounts and sessions | Working | |
| Adding, pausing, resuming and deleting endpoints | Working | |
| Scheduled and manual checks | Working | |
| Dashboard, monitoring and logs pages | Working | |
| Editing an endpoint | In progress | The API route and a form exist, but the action is disabled in the UI |
| "Expected status" when adding an endpoint | In progress | The field is shown, but its value is not sent or used |
| Settings page | In progress | Interface only: general settings, webhook notifications, log retention, CSV export and clearing logs do nothing yet |
| Endpoint details header, dashboard search and monitoring card menu | In progress | The header shows fixed method, interval and timeout values; the search box and card menu do nothing yet |
| Password reset | In progress | The form exists, but no email is sent |
| "My account" and "Security & sessions" | In progress | Menu items are disabled |
| Email verification and admin role | In progress | Present in the database schema only |
| Queue-based scheduling | Planned | Will replace the in-process timer |

## Tech stack

| Layer | Technology |
| --- | --- |
| App framework | Nuxt 4, Vue 3, TypeScript |
| Interface | Nuxt UI 4, Tailwind CSS 4, Chart.js with vue-chartjs |
| Server | Nitro (part of Nuxt), undici for outgoing checks, Zod for validation |
| Database | PostgreSQL through Prisma 7 |
| Rate limiting | Redis |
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

Create a `.env` file in the project root and replace the placeholders:

```dotenv
DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/DATABASE_NAME"
REDIS_URL="redis://localhost:6379"

# Needed outside development only
# TRUSTED_PROXY_IP="YOUR_PROXY_IP"
```

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `REDIS_URL` | Yes | Redis connection string. Without Redis, login and registration return `503` |
| `TRUSTED_PROXY_IP` | Outside development | IP address of the reverse proxy in front of the app |

`.env` is ignored by Git. Do not commit it.

### 3. Create the database tables

```bash
pnpm prisma migrate deploy
```

To update an existing installation, stop the app before you pull the changes, then run this command again. The first start afterwards permanently deletes check logs older than 30 days, so back up the database first if you want to keep them.

### 4. Run

```bash
pnpm dev
```

Open <http://localhost:3000/register> and create an account. There is no seed data or default user.

### Running a production build

Outside development, the app has to run behind a reverse proxy that serves it over HTTPS, because the session cookie is marked `Secure`. The proxy must connect from `TRUSTED_PROXY_IP` and set the `X-Real-IP` header to the client's address. Without such a proxy you cannot register or log in, including through `pnpm preview`.

## Scripts

| Command | What it does |
| --- | --- |
| `pnpm dev` | Starts the development server |
| `pnpm build` | Builds the app for production |
| `pnpm preview` | Serves the production build locally |
| `pnpm generate` | Runs Nuxt static generation. The app needs its server, so use `build` instead |
| `pnpm prisma generate` | Regenerates the Prisma client. Needed only after changing the schema, because the client is committed |
| `node --test tests/*.test.mjs` | Runs the unit tests |

`pnpm install` also runs `nuxt prepare` through the `postinstall` script.

## How monitoring works

```mermaid
flowchart TD
    A[Timer runs every 5 seconds] --> B[Load endpoints that are not paused]
    B --> C{Interval elapsed?}
    C -- No --> D[Skip until a later run]
    C -- Yes --> E[Validate URL and resolved IP addresses]
    E -- Rejected --> H[Offline]
    E -- Allowed --> F[Send GET or HEAD request]
    F -- 2xx or 3xx --> G[Online]
    F -- Other status, error or timeout --> H
    G --> I[Update endpoint and save check log]
    H --> I
```

The timer starts with the server, in [`server/plugins/monitoring.ts`](server/plugins/monitoring.ts). Redirects are not followed, so a `3xx` response counts as online. Manual checks use the same code path, and open pages refresh their data every 5 seconds.

Two consequences of the current design:

- The timer lives inside the server process, so run **only one instance**. Several instances would check the same endpoints more than once.
- Due endpoints are checked one after another, so slow ones can delay the rest.

## API

All routes except register, login and logout require a valid session cookie.

| Method | Route | Description |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Create an account |
| `POST` | `/api/auth/login` | Log in and set the session cookie |
| `POST` | `/api/auth/logout` | End the current session |
| `GET` | `/api/auth/session` | Get the current user and session |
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
| `DELETE` | `/api/logs` | Delete all your logs |

## Project structure

```text
api-monitor/
├── app/                  Client application
│   ├── components/       UI components grouped by feature
│   ├── composables/      Data fetching, auth state, filters and polling
│   ├── layouts/          App and auth layouts
│   ├── middleware/       Page guards for users and guests
│   └── pages/            Routes
├── prisma/               Database schema and migrations
├── server/
│   ├── api/              API routes
│   ├── generated/prisma/ Generated Prisma client
│   ├── plugins/          Monitoring timer and log cleanup
│   ├── services/         Runs checks, stores results and computes log statistics
│   └── utils/            Sessions, rate limits, URL validation, database and Redis clients
├── shared/schemas/       Account validation schemas shared by client and server
└── tests/                Node.js tests
```

The [Prisma schema](prisma/schema.prisma) has four models: `User`, `Session`, `Endpoint` and `CheckLog`. Deleting a user removes their sessions and endpoints, and deleting an endpoint removes its logs.

## Security and limits

**Accounts**

- Passwords are hashed with argon2id.
- The session token is random. The database stores only its SHA-256 hash, and the browser receives it in an `httpOnly`, `SameSite=Lax` cookie.
- A session lasts up to 24 hours, or 30 days with "remember me".

**Outgoing checks**

- Only `http` and `https` URLs on ports 80 and 443 are requested.
- Hosts that resolve to private, loopback or other non-public IP addresses are rejected.

**Limits**

| Limit | Value |
| --- | --- |
| Endpoints per user | 10 by default |
| Check interval | 5 to 86,400 seconds (the form offers 30 seconds to 30 minutes) |
| Request timeout | 1,000 to 30,000 ms |
| Login attempts | 20 per 5 minutes per IP address, 5 per 5 minutes per username |
| Registration attempts | 3 per 15 minutes per IP address |
| Concurrent password operations | 4 |

Check logs are kept for 30 days. The server deletes older ones when it starts and then every hour. The period is fixed; the log retention selector on the Settings page is not connected yet.

## Roadmap

- [ ] Enable endpoint editing in the UI
- [ ] Apply the "Expected status" setting to checks
- [ ] Connect the Settings page: general settings, webhook notifications, log retention, CSV export and clearing logs
- [ ] Show real endpoint settings on the details page, and connect the dashboard search and monitoring card menu
- [ ] Send password reset emails
- [ ] Add account and session management pages
- [ ] Add email verification and admin features
- [ ] Move scheduling from the in-process timer to a queue with a separate worker

## License

No license has been chosen for this project yet.
