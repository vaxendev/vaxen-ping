# Log pagination and 30-day retention: design

## Problem

`CheckLog` rows are never deleted. `GET /api/logs` and `GET /api/endpoints/:id/logs` return every row, and open pages fetch them again every 5 seconds to compute counts, uptime, averages and charts in the browser. Ten endpoints checked every 30 seconds make 28,800 rows a day, or 864,000 in 30 days.

## Goal

The database holds at most about 30 days of logs, and no request returns more than one page of rows or a fixed-size summary. The screens look the same as before.

## Approaches

| Approach | Decision | Reason |
| --- | --- | --- |
| Server-side pages and aggregates, fixed 30-day cleanup | **Chosen** | Bounds both the table and every response |
| Return only the newest N rows | Rejected | Uptime, counts and charts would be wrong |
| Paginate only the two log lists | Rejected | Dashboard, endpoints and monitoring would still load everything |
| Retention period per user | Rejected | Needs a stored setting and more work, and "forever" keeps growing |

## Design

**Retention.** A separate Nitro plugin deletes logs with `checkedAt` older than 30 days, once at server start and then every hour. Runs never overlap, and a database error is logged without stopping the server. A new index on `checkedAt` supports the delete. Between runs a log can be up to one hour older than 30 days.

**Lists.** `GET /api/logs` and `GET /api/endpoints/:id/logs` take a page, a page size (at most 200) and a status. `/api/logs` also takes a time range and a URL search. Invalid values give 400. The order is newest first, with the id as tie-breaker.

**Aggregates.** Three new routes return results only:

- `GET /api/logs/summary`: totals, the 5 newest logs and, per endpoint, the latest check, the last 20 response times and 24 hours of uptime.
- `GET /api/logs/series`: chart points for all endpoints or one of them, with minimum, average and maximum.
- `GET /api/endpoints/:id/stats`: latest check, average response time, 24-hour uptime and the uptime blocks for 24 hours, 7 days and 30 days.

**Charts.** Each point is the average of a time bucket, with at most 121 points. Minimum, average and maximum come from the raw rows. The bucket shrinks when the data covers only part of the range, so a new endpoint still gets a chart after two checks.

**Unchanged rules.** Uptime, block boundaries, rounding and the treatment of failed and pending checks stay as the browser computes them now. Failed checks have a response time and count in averages.

**Access.** Every query is limited to the signed-in user's endpoints. An unknown endpoint and another user's endpoint both give 404.

**Time zones.** `checkedAt` is a timestamp without time zone that holds UTC. Queries compare it only with parameters computed in JavaScript, so the database time zone has no effect.

## User-visible changes

- Charts show averages instead of every check.
- "All time" on the logs page means the last 30 days at most.
- Log search waits 300 ms after the last keystroke.

## Known costs

- All-time totals still read all of a user's rows on each poll. 345,000 rows took about 80 ms on the test server. This is acceptable at the default limit of 10 endpoints.
- The responses of the two list routes change from an array to an object.
- The first cleanup after an upgrade can delete many rows at once, and they cannot be recovered.

## Out of scope

The Settings page (its log retention selector stays unconnected), the sequential scheduler, account lockout, manual check limits and the type errors in `useMonitoringEngine`.
