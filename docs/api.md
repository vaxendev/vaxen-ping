# API and webhooks

Reference for the HTTP routes and for the messages that VaxenPing sends. For setup, see the [README](../README.md).

## Authentication

All routes require a valid session cookie, except `/api/health` and the register, login, logout, forgot password, reset password and verify email routes. `POST /api/auth/login` sets the cookie. There are no API keys.

`POST /api/auth/register` returns `403` with the message `Registration is closed` when `NUXT_PUBLIC_REGISTRATION_ENABLED` is `false`.

The `/api/admin` routes also require the admin role.

Requests over a [rate limit](limits.md#limits) return `429` with a `Retry-After` header.

## Routes

| Method | Route | Description |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Create an account, or `403` when registration is closed |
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
| `DELETE` | `/api/account/sessions/:id` | Sign out one of your other sessions |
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
| `GET` | `/api/health` | State of the database |

The CSV file is named `vaxen-ping-logs-<date>.csv`.

## Webhooks

[Alerts](../README.md#alerts) lists the events and when each one is sent.

Addresses on `discord.com` or `discordapp.com`, including subdomains, whose path starts with `/api/webhooks/`, and addresses on `hooks.slack.com`, get a message in the format of that service. Discord shows it under the name VaxenPing. Every other address gets a `POST` with this JSON and the `User-Agent` header `vaxen-ping`:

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

### Delivery and retries

Any `2xx` answer within 10 seconds counts as delivered.

| Result | What happens |
| --- | --- |
| Network error, timeout, `408`, `429` or `5xx` | Tried again, up to five attempts in total. The pauses are 10, 20, 40 and 80 seconds |
| `429` with a `Retry-After` header | The next try waits at least that long, up to 15 minutes |
| Any other answer, redirects included | Fails at once |
| An address that [is not allowed](limits.md#outgoing-requests) | Fails at once |

Test messages are sent once and not tried again. The Settings page lists the last ten deliveries, without test messages.

If a process crashes at the wrong moment, a message can arrive twice.
