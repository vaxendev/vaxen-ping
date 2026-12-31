# Without Redis Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** VaxenPing runs on PostgreSQL alone, with the same screens, limits and guarantees, and Redis and BullMQ are gone.

**Architecture:** Endpoints, webhook deliveries and mail jobs are rows that a process claims with a lease in one SQL statement. One poller helper drives all three. Rate limits are one upsert per hit.

**Tech Stack:** Nuxt 4.7.1, TypeScript, Prisma 7 with `@prisma/adapter-pg`, PostgreSQL, `node --test`.

**Spec:** `docs/superpowers/specs/2027-01-01-without-redis-design.md`

## Global Constraints

- No new dependencies. pnpm only.
- No code comments. Existing comments in code you keep may stay. 4 spaces, no semicolons, single quotes, relative imports in `server/`.
- A file imported by a test uses `.ts` in its relative value imports, and must not import `utils/prisma`, the generated Prisma client (types are fine), `#shared` values or Nitro auto-imports. The generated client cannot be loaded by `node --test`, because it imports `.js` names.
- SQL functions take the database as their first parameter, `db: SqlDb`. The app passes `prisma` or a transaction, the tests pass a small `pg` wrapper. Give every SQL parameter an explicit cast.
- Every due, lease and window comparison uses `now() AT TIME ZONE 'UTC'` in the statement. Never pass a JavaScript date for them, and never rely on a `CURRENT_TIMESTAMP` default in raw inserts.
- `UPDATE ... RETURNING` does not keep the order of the CTE. The order decides only which rows a claim takes, so no code or test may rely on an order inside one batch.
- No session advisory locks. No transaction or connection is held during an outgoing request.
- Never read, print or commit `.env`. Never touch the databases `api_monitor` and `api_monitor_wt`, and never stop the PostgreSQL server on port 5432.
- Never log webhook URLs, mail addresses, tokens or connection strings.
- Limits, windows, messages and status codes stay as they are.
- Each task ends with `pnpm test`, `pnpm test:db`, `pnpm typecheck` and `pnpm build` passing. Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

1. **The database is away exactly when a webhook or mail was sent:** the result is saved after the outage and the same process does not send again. Tests in Tasks 1 and 2.
2. **An endpoint whose check always ends in an unexpected error:** it must not be checked in a tight loop. Test in Task 2.
3. **An endpoint is edited or deleted while its check runs:** when the URL, method or expected status changed, or the endpoint is gone, the old result is not saved. A pause, or a new name, interval or timeout, behaves as today: the result is saved. No edit breaks the lease. Tests in Task 2.
4. **A login name that is very long or contains a NUL character:** the rate limit counts it and does not answer `503`. Test in Task 3.
5. **The API answers for endpoints:** the lease columns must not appear in them. Checked in Tasks 1 and 4.

## Order and ownership

| Task | Depends on | Runs beside |
| --- | --- | --- |
| 1 Foundation | none | none |
| 2 Checks and webhooks | 1 | 3 |
| 3 Rate limits and mail | 1 | 2 |
| 4 Join, remove, run | 2, 3 | none |

Shared files, each with one owner per phase:

| File | Owner |
| --- | --- |
| `package.json` | 1 (script `test:db`), then 4 (removals and lockfile) |
| `prisma/`, `server/generated/` | 1 only |
| `server/utils/monitoringLimits.ts` | 1 adds all constants, 4 removes the old ones |
| `server/plugins/monitoring.ts` | 1, then 4 |
| `tests/db/helpers.mjs` | 1 only |
| `server/queues/notificationsQueue.ts`, `server/utils/redis.ts` | Tasks 2 and 3 stop using them, 4 deletes them |
| `server/services/cleanup.ts` | 3 only |
| `README.md`, `docs/`, `.env.example` | 4 only |

If Task 2 or 3 needs a change in a file it does not own, stop and report it.

## A database for the tests

Use a private throwaway server from the installed PostgreSQL 18 programs. It needs no password from anywhere and may be stopped at will. Task 2 uses port 55432 and Task 3 port 55433 if they run at once. In Git Bash, with `PG="/c/Program Files/PostgreSQL/18/bin"` and `D` a new folder in your scratch directory:

```bash
"$PG/initdb" -D "$D" -U test -A trust -E UTF8 --locale=C
"$PG/pg_ctl" -D "$D" -o "-p 55432 -c listen_addresses=127.0.0.1" -l "$D.log" -w start
"$PG/createdb" -h 127.0.0.1 -p 55432 -U test vaxenping_test
export TEST_DATABASE_URL="postgresql://test@127.0.0.1:55432/vaxenping_test"
```

At the end of the task run `"$PG/pg_ctl" -D "$D" -m fast stop` and delete the folder.

---

### Task 1: Schema, poller and database tests

**Files:**
- Modify: `prisma/schema.prisma`, `package.json`, `server/utils/monitoringLimits.ts`, `server/plugins/monitoring.ts`, `server/queues/monitoringQueue.ts`, `server/workers/monitoringWorker.ts`, `server/workers/startWorker.ts`, `server/api/endpoints/index.get.ts`, `server/api/endpoints/index.post.ts`, `server/api/endpoints/[id].get.ts`, `server/api/endpoints/[id].patch.ts`
- Create: `prisma/migrations/20270101120000_without_redis/migration.sql`, `server/utils/sqlDb.ts`, `server/utils/saveUntilDone.ts`, `server/utils/endpointFields.ts`, `server/workers/poller.ts`, `server/workers/cleanupWorker.ts`, `server/workers/webhookWorker.ts`, `server/workers/mailWorker.ts`
- Delete: `server/workers/notificationsWorker.ts`
- Regenerate: `server/generated/prisma`
- Test: `tests/poller.test.mjs`, `tests/saveUntilDone.test.mjs`, `tests/db/helpers.mjs`, `tests/db/migration.test.mjs`, `tests/db/poller.test.mjs`

**Interfaces, produced:**

```ts
// server/utils/sqlDb.ts
export interface SqlDb {
    $queryRaw<T>(query: TemplateStringsArray, ...values: unknown[]): Promise<T>
    $executeRaw(query: TemplateStringsArray, ...values: unknown[]): Promise<number>
}

// server/utils/saveUntilDone.ts
export function saveUntilDone(save: () => Promise<unknown>, options?: { retryMs?: number, log?: (message: string) => void }): Promise<void>

// server/utils/endpointFields.ts
export const omitCheckLease = { checkLockToken: true, checkLockedUntil: true } as const

// server/workers/poller.ts
export interface RunningWorker { close(): Promise<void> }
export interface PollerOptions<T extends { id: string }> {
    name: string
    concurrency: number
    intervalMs: number
    claim(limit: number, runningIds: string[]): Promise<T[]>
    run(job: T): Promise<void>
    retryMs?: number
    claimTimeoutMs?: number
    closeTimeoutMs?: number
    log?: (message: string) => void
}
export function startPoller<T extends { id: string }>(options: PollerOptions<T>): RunningWorker

// server/workers/cleanupWorker.ts
export function startCleanupWorker(): RunningWorker
```

New constants in `monitoringLimits.ts`: `CHECK_POLL_MS = 1000`, `WEBHOOK_POLL_MS = 1000`, `MAIL_POLL_MS = 2000`, `POLL_RETRY_MS = 5000`, `CLAIM_TIMEOUT_MS = 10_000`, `CLOSE_TIMEOUT_MS = 10_000`, `SAVE_RETRY_MS = 1000`, `CHECK_RETRY_MS = 5000`, `WEBHOOK_LEASE_MS = 60_000`, `MAIL_LEASE_MS = 120_000`, `MAIL_ATTEMPTS = 3`, `MAIL_RETRY_DELAY_MS = 10_000`, `RATE_LIMIT_TIMEOUT_MS = 2000`.

- [ ] **Step 1: Change the schema.** Add to `Endpoint`: `checkLockToken String?`, `checkLockedUntil DateTime?`. Add to `WebhookDelivery`: `nextAttemptAt DateTime?`, `lockedUntil DateTime?`. Add `mailJobs MailJob[]` to `User`, and:

```prisma
model MailJob {
  id          String        @id @default(uuid())
  type        AuthTokenType
  userId      String
  attempts    Int           @default(0)
  runAt       DateTime?
  lockedUntil DateTime?
  createdAt   DateTime      @default(now())

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
}

model RateLimit {
  key       String   @id
  count     Int
  expiresAt DateTime
}
```

- [ ] **Step 2: Write the migration by hand** and run `pnpm prisma generate`:

```sql
ALTER TABLE "Endpoint" ADD COLUMN "checkLockToken" TEXT,
ADD COLUMN "checkLockedUntil" TIMESTAMP(3);

ALTER TABLE "WebhookDelivery" ADD COLUMN "nextAttemptAt" TIMESTAMP(3),
ADD COLUMN "lockedUntil" TIMESTAMP(3);

CREATE TABLE "MailJob" (
    "id" TEXT NOT NULL,
    "type" "AuthTokenType" NOT NULL,
    "userId" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "runAt" TIMESTAMP(3),
    "lockedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MailJob_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RateLimit" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RateLimit_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "MailJob_userId_idx" ON "MailJob"("userId");

ALTER TABLE "MailJob" ADD CONSTRAINT "MailJob_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
```

- [ ] **Step 3: Hide the lease columns.** Pass `omit: omitCheckLease` to the four `prisma.endpoint` or `tx.endpoint` calls whose result is returned to the client: `findMany` in `index.get.ts`, `create` in `index.post.ts`, `findUnique` in `[id].get.ts`, `update` in `[id].patch.ts`.

- [ ] **Step 4: Add `"test:db": "node --test --test-concurrency=1 tests/db/*.test.mjs"`** to `package.json`, and `tests/db/helpers.mjs` with:
  - `openTestDatabase({ timezone, url } = {})`, which returns `{ db, pool, close }`. The pool has an `error` listener that does nothing, because a cut idle connection would otherwise end the test process. It throws `TEST_DATABASE_URL is not set` or `The name of the test database must end in _test` before it connects. It runs `prisma migrate deploy` once per test process, with `DATABASE_URL` set to the test URL for that child process and its output shown only on failure, with the connection string removed. `timezone` is passed as the `pg` option `options: '-c TimeZone=<value>'`.
  - `db` implements `SqlDb` on the pool: the strings are joined with `$1`, `$2` and so on, `$queryRaw` returns the rows and `$executeRaw` the row count.
  - `reset(db)` truncates `"User"` and `"RateLimit"` with `CASCADE`. Every test file calls it before each test and once at the end.
  - `addUser(db, values)`, `addEndpoint(db, values)`, `addDelivery(db, values)` insert a row with defaults and return its id. Times are given as `secondsAgo` and computed by the database in UTC.
  - `startDatabaseProxy(targetUrl)`, which returns `{ url, stop(), start(), close() }`: a `node:net` server on 127.0.0.1 that forwards to the test server. `stop` cuts all connections and refuses new ones on the same port until `start`.

- [ ] **Step 5: Write `tests/db/migration.test.mjs`:**
  - `The migrations and the Prisma schema agree`: after `openTestDatabase`, and with `DATABASE_URL` set to `TEST_DATABASE_URL` for the child process, `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` exits with 0.
  - `The migration keeps existing rows`: in a second database whose name ends in `_upgrade_test`, created and dropped by the test, apply the SQL of all earlier migrations, insert a user, an endpoint and a pending delivery, apply the new file, and expect the same rows with `null` in the four new columns.
  - `A database whose name does not end in _test is refused`: `assert.rejects(openTestDatabase({ url: 'postgresql://test@127.0.0.1:1/other' }), /must end in _test/)`.

- [ ] **Step 6: Write the failing tests for the helpers.** `tests/saveUntilDone.test.mjs`: `A save is repeated until it works` (two failures, then success: 3 calls, one log line). `tests/poller.test.mjs`, with fake `claim` and `run` and intervals of a few milliseconds:
  - `Only free slots are claimed`: concurrency 3 with two jobs running, the next `limit` is 1 and `runningIds` holds the two ids.
  - `A full batch is followed by another claim as soon as a slot is free`: with `intervalMs: 60_000` and concurrency 1, three waiting jobs all run.
  - `After a batch that is not full the poller waits`: with `intervalMs: 60_000` and no jobs, there is exactly one claim.
  - `No claim is made while every slot is taken`.
  - `A job that throws frees its slot and does not stop the poller`.
  - `A failed claim is logged, waits and is repeated`: one failure and then a job, which runs, with one log line that has no text of the error message.
  - `A claim that never answers counts as failed`: `claimTimeoutMs: 10`, then the next claim runs.
  - `Jobs of a claim that answers too late are run`: the claim resolves with one job after its time limit, and the job runs once. The same after `close` was called: the job does not run.
  - `Close claims nothing new and waits for running jobs`, including the jobs of a claim that was under way.
  - `Close gives up after its time limit`: a job that never ends and `closeTimeoutMs: 20`.

- [ ] **Step 7: Implement.** Run `pnpm test` first and see the new tests fail for missing modules. Rules for the poller that the tests leave open: one claim at a time, the first one at once, `claim` wrapped in `abortable` with `AbortSignal.timeout(claimTimeoutMs)`, the log message is `[<name>] Could not claim jobs (<getErrorName>)` through `createThrottledLog`, and a job that throws is logged as `[<name>] Job failed (<getErrorName>)`. A free slot does not shorten the wait after a failed claim. When a claim that timed out resolves later, its jobs are run and count as running, even if that exceeds `concurrency` for a moment, and the free slots never go below 0. If the poller is closing by then, they are not run, and their leases end by themselves.

- [ ] **Step 8: Write `tests/db/poller.test.mjs`** with a poller whose `claim` runs `SELECT 1` through the proxy: `The poller recovers after the database was away` (stop the proxy, see a failed claim, start it, see a successful one, with `retryMs: 50`, without creating a new pool or poller).

- [ ] **Step 9: Split the workers so that Tasks 2 and 3 share no file.** Move `startWebhookWorker` to `webhookWorker.ts` and `startMailWorker` to `mailWorker.ts`, still on BullMQ. `startWorker.ts` imports `RunningWorker` from `poller.ts`. `startCleanupWorker` runs `runCleanup(new Date())` at once and every `CLEANUP_INTERVAL_MS`, never two runs at a time, and `close` clears the timer and waits up to `CLOSE_TIMEOUT_MS` for a running one. Remove the cleanup scheduler and `cleanup-start` from `monitoringQueue.ts` and the `cleanup` branch from `monitoringWorker.ts`. The plugin starts the four workers for `all` and `worker`, and imports `RunningWorker` from `poller.ts`.

- [ ] **Step 10: Run** `pnpm test`, `pnpm test:db`, `pnpm typecheck`, `pnpm build`. All exit 0. Commit: `feat: prepare PostgreSQL for background jobs`.

---

### Task 2: Checks and webhooks

**Files:**
- Create: `server/queues/checkQueue.ts`, `server/queues/webhookQueue.ts`, `server/services/checkLease.ts`
- Modify: `server/services/monitoring.ts`, `server/workers/monitoringWorker.ts`, `server/workers/webhookWorker.ts`, `server/utils/webhookDelivery.ts`, `server/utils/checkGuard.ts`, `tests/webhookDelivery.test.mjs`, `tests/checkGuard.test.mjs`
- Delete: `server/utils/checkLock.ts`, `server/workers/processors/webhook.ts`
- Test: `tests/db/checkQueue.test.mjs`, `tests/db/checkLease.test.mjs`, `tests/db/webhookQueue.test.mjs`

**Interfaces:**
- Consumes from Task 1: `SqlDb`, `startPoller`, `saveUntilDone`, the constants, `tests/db/helpers.mjs`.
- Produces for Task 4: `startMonitoringWorker(): RunningWorker` and `startWebhookWorker(): RunningWorker`, with unchanged names.

```ts
// server/queues/checkQueue.ts
export interface CheckClaim { id: string, token: string, timeout: number }
export function claimDueChecks(db: SqlDb, limit: number, runningIds: string[]): Promise<CheckClaim[]>
export function claimCheck(db: SqlDb, id: string): Promise<CheckClaim | null>
export function releaseCheck(db: SqlDb, claim: CheckClaim, holdMs?: number): Promise<void>

// server/queues/webhookQueue.ts
export interface ClaimedDelivery { id: string, attempts: number, event: WebhookEvent, payload: WebhookPayload, webhookUrl: string }
export function claimDeliveries(db: SqlDb, limit: number, runningIds: string[]): Promise<ClaimedDelivery[]>
export function saveDelivery(db: SqlDb, delivery: Pick<ClaimedDelivery, 'id' | 'attempts'>, update: DeliveryUpdate): Promise<boolean>

// server/utils/webhookDelivery.ts
export interface DeliveryUpdate { status: DeliveryStatus, responseStatus: number | null, errorMessage: string | null, retryInMs: number | null }
export function getRetryDelay(attempts: number, retryAfterMs?: number): number
export function createDeliveryProcessor(options: {
    send(url: string, event: WebhookEvent, payload: WebhookPayload): Promise<WebhookResult>
    save(delivery: ClaimedDelivery, update: DeliveryUpdate): Promise<unknown>
    saveRetryMs?: number
}): (delivery: ClaimedDelivery) => Promise<void>

// server/services/checkLease.ts
export interface CheckTarget { url: string, method: HttpMethod, expectedStatus: string }
export interface CheckState { status: 'ONLINE' | 'OFFLINE', isSlow: boolean, checkedAt: Date }
export function claimAndRun<T>(db: SqlDb, id: string, run: (claim: CheckClaim) => Promise<T>): Promise<T>
export function runWithLease<T>(db: SqlDb, claim: CheckClaim, run: (claim: CheckClaim) => Promise<T>): Promise<T>
export function saveCheck(db: SqlDb, claim: CheckClaim, target: CheckTarget, state: CheckState): Promise<boolean>

// server/services/monitoring.ts
export function monitorEndpoint(id: string, userId: string): Promise<CheckResult>
export function runClaimedCheck(claim: CheckClaim, userId?: string): Promise<CheckResult>
```

- [ ] **Step 1: Write the failing tests in `tests/db/checkQueue.test.mjs`:**
  - `Two claimers at once never get the same endpoint`: 40 due endpoints, 8 parallel `claimDueChecks(db, 10, [])` on separate connections, repeated until all return `[]`: 40 ids, 40 different ones.
  - `Never checked and overdue endpoints are due`: never checked and exactly 60 s ago with interval 60 are claimed, 50 s ago is not.
  - `Paused endpoints and those of disabled users are not claimed`.
  - `An edited interval counts at once`: last check 50 s ago, interval 60, nothing. After an update to 30, claimed.
  - `A locked row is skipped without waiting`: a transaction on another connection holds `SELECT ... FOR UPDATE` on one of three due rows. The claim returns the other two within 1 second, and the third is claimed after the rollback.
  - `The oldest due endpoint comes first`: two claims with limit 1. The first returns the never checked one, the second the one that has been due longest, not the one with the oldest `lastCheckAt` and a long interval.
  - `The lease lasts the timeout plus 15 seconds`: timeout 1000 gives 16 s, within 1 s, measured by the database.
  - `An expired lease is claimed again with another token`.
  - `An id that is still running is left out`, even with an expired lease.
  - `A manual check and a scheduled one exclude each other`: `claimCheck` after `claimDueChecks` returns `null`, and the other way round nothing is claimed. An endpoint that is not due can be claimed manually.
  - `Only the matching token releases the lease`: releasing with the old token leaves the newer lease in place.
  - `A lease that is held keeps the endpoint back`: `releaseCheck(db, claim, 5000)`, then nothing is claimed.
  - `Deleting an endpoint during its check does no harm`: `releaseCheck` resolves.
  - `Another time zone in the session changes nothing`: the due and lease tests pass with `timezone: 'Asia/Tokyo'` and `'America/New_York'`.

- [ ] **Step 2: Implement `checkQueue.ts`.** `$token` is one `randomUUID()` per call, `$grace` is `LOCK_GRACE_MS`. `$name` stands for a template parameter.

```sql
WITH due AS MATERIALIZED (
    SELECT e."id"
    FROM "Endpoint" e
    JOIN "User" u ON u."id" = e."userId"
    WHERE NOT e."isPaused"
        AND u."isActive"
        AND (
            e."lastCheckAt" IS NULL
            OR e."lastCheckAt" + e."interval" * interval '1 second' <= now() AT TIME ZONE 'UTC'
        )
        AND (e."checkLockedUntil" IS NULL OR e."checkLockedUntil" <= now() AT TIME ZONE 'UTC')
        AND e."id" <> ALL($runningIds::text[])
    ORDER BY GREATEST(e."lastCheckAt" + e."interval" * interval '1 second', e."checkLockedUntil") ASC NULLS FIRST
    LIMIT $limit::int
    FOR NO KEY UPDATE OF e SKIP LOCKED
)
UPDATE "Endpoint" e
SET "checkLockToken" = $token::text,
    "checkLockedUntil" = now() AT TIME ZONE 'UTC' + (e."timeout" + $grace::int) * interval '1 millisecond'
FROM due
WHERE e."id" = due."id"
RETURNING e."id", e."checkLockToken" AS "token", e."timeout"
```

```sql
UPDATE "Endpoint"
SET "checkLockToken" = $token::text,
    "checkLockedUntil" = now() AT TIME ZONE 'UTC' + ("timeout" + $grace::int) * interval '1 millisecond'
WHERE "id" = $id::text
    AND ("checkLockedUntil" IS NULL OR "checkLockedUntil" <= now() AT TIME ZONE 'UTC')
RETURNING "id", "checkLockToken" AS "token", "timeout"
```

```sql
UPDATE "Endpoint"
SET "checkLockToken" = NULL,
    "checkLockedUntil" = CASE WHEN $holdMs::int > 0
        THEN now() AT TIME ZONE 'UTC' + $holdMs::int * interval '1 millisecond' END
WHERE "id" = $id::text AND "checkLockToken" = $token::text
```

- [ ] **Step 3: Write the failing tests in `tests/db/checkLease.test.mjs`.** `services/monitoring.ts` cannot be loaded by `node --test`, so the rules live in `checkLease.ts`, which imports only `h3` and files that tests can load:
  - `The lease is released after a check`: `runWithLease` returns the result of `run`, and both lease columns are null.
  - `An unexpected error keeps the endpoint back for 5 seconds`: `run` throws `new Error('x')`, the same error is rethrown, the token is null and `checkLockedUntil` is 5 s ahead, within 1 s, by the database clock.
  - `An H3 error releases at once`: `run` throws `createError({ statusCode: 409 })`, the same error is rethrown and both columns are null.
  - `A release that fails does not hide the result`: with a `db` whose `$executeRaw` rejects, `runWithLease` still returns the result.
  - `A manual check of a leased endpoint is refused`: `claimAndRun` rejects with 409 `Endpoint is already being checked`, and `run` is not called.
  - `A manual check without a database is refused`: with a `db` that rejects, 503 `Service temporarily unavailable`.
  - `A result for another target is not saved`: after an edit of the URL, the method or the expected status, `saveCheck` returns `false` and `status` and `lastCheckAt` are unchanged. The same for a deleted endpoint.
  - `A result with an old token is not saved`: expire the lease, claim again, then `saveCheck` with the first claim returns `false` and with the second `true`.
  - `A pause or a new name, interval or timeout does not stop the result`: `saveCheck` returns `true`.
  - `The check time is stored in UTC`: with `timezone: 'Asia/Tokyo'`, `lastCheckAt` equals the given `checkedAt`, `statusChangedAt` changes only together with the status, and `updatedAt` is now.

- [ ] **Step 4: Implement `checkLease.ts` and change `services/monitoring.ts`.** `runWithLease` always releases. After an error that is not `isError(error)` from `h3` it passes `CHECK_RETRY_MS` as `holdMs`, otherwise 0. An error while releasing is ignored, because the lease ends by itself. `saveCheck` returns whether one row changed, with `$checkedAt` as `state.checkedAt.toISOString()`:

```sql
UPDATE "Endpoint"
SET "status" = $status::text::"EndpointStatus",
    "isSlow" = $isSlow::boolean,
    "lastCheckAt" = $checkedAt::text::timestamptz AT TIME ZONE 'UTC',
    "statusChangedAt" = CASE WHEN "status" = $status::text::"EndpointStatus"
        THEN "statusChangedAt" ELSE $checkedAt::text::timestamptz AT TIME ZONE 'UTC' END,
    "updatedAt" = now() AT TIME ZONE 'UTC'
WHERE "id" = $id::text
    AND "url" = $url::text
    AND "method" = $method::text::"HttpMethod"
    AND "expectedStatus" = $expectedStatus::text
    AND "checkLockToken" = $token::text
```

  - `monitorEndpoint` keeps its order and answers: 404 for a foreign or missing endpoint, then `claimAndRun(prisma, id, ...)`. `runClaimedCheck` is `runWithLease(prisma, claim, ...)`. Both run the same inner function, which is the current body after the lock.
  - That body uses `claim.timeout` for the request, so that a timeout raised in between cannot outlast the lease. In its transaction `saveCheck(tx, claim, endpoint, ...)` replaces `tx.endpoint.updateMany`, and `false` leads to the current 409.
  - `getCheckGuard` and its test go, because `saveCheck` replaces them. `shouldResetCheck` stays.
  - `queueDeliveries` goes. The transaction no longer needs the ids of the deliveries, only whether the endpoint was updated.
  - `monitoringWorker.ts` becomes a poller named `Monitoring` with `CHECK_CONCURRENCY` and `CHECK_POLL_MS`. It calls `runClaimedCheck`, ignores 404 and 409 and logs other errors as today.

- [ ] **Step 5: Write the failing tests in `tests/db/webhookQueue.test.mjs`:**
  - `Two claimers at once never get the same delivery`: 300 deliveries, 8 claimers of 50.
  - `A locked row is skipped without waiting`: a transaction on another connection holds `SELECT ... FOR UPDATE` on one of three due rows. The claim returns the other two within 1 second, and the third is claimed after the rollback.
  - `A claim counts the try and returns what is needed to send`: `attempts` 1, event, payload and address.
  - `A delivery is not claimed before its next try`: `retryInMs: 10_000`, nothing is claimed. After moving `nextAttemptAt` into the past, claimed with `attempts` 2.
  - `The next try is stored by the database clock`: `retryInMs: 900_000` gives a wait of 900 s, within 1 s, also with `timezone: 'Asia/Tokyo'`.
  - `An expired lease is claimed again`, and `An id that is still running is left out`.
  - `A late result does not overwrite the newer try`: claim, expire the lease, claim again, `saveDelivery` with the first claim returns `false` and changes nothing, with the second it returns `true`.
  - `A delivery that crashes the process each time ends after five tries`: five times claim and expire, then the sixth claim returns nothing, the row is `FAILED` with `attempts` 5 and `Could not reach the webhook`.
  - `A webhook that was turned off fails without a try`: webhook disabled, no address, no settings and disabled user each give `FAILED`, `Webhook is turned off` and `attempts` 0.
  - `A delivered webhook keeps no error`: `DELIVERED` sets `deliveredAt` in UTC and clears `lockedUntil` and `nextAttemptAt`.
  - `Deleting the user removes the deliveries, deleting the endpoint keeps them`: after the endpoint is deleted, the delivery has `endpointId` null and is still claimed.

- [ ] **Step 6: Implement `webhookQueue.ts`.** `$unreachable` is `Could not reach the webhook`, exported from `webhookDelivery.ts` as `UNREACHABLE`. `saveDelivery` returns whether one row changed.

```sql
WITH due AS MATERIALIZED (
    SELECT d."id",
        s."webhookUrl",
        CASE
            WHEN NOT u."isActive" OR s."webhookEnabled" IS NOT TRUE OR s."webhookUrl" IS NULL
                THEN 'Webhook is turned off'
            WHEN d."attempts" >= $maxAttempts::int THEN $unreachable::text
        END AS "failure"
    FROM "WebhookDelivery" d
    JOIN "User" u ON u."id" = d."userId"
    LEFT JOIN "UserSettings" s ON s."userId" = d."userId"
    WHERE d."status" = 'PENDING'
        AND (d."nextAttemptAt" IS NULL OR d."nextAttemptAt" <= now() AT TIME ZONE 'UTC')
        AND (d."lockedUntil" IS NULL OR d."lockedUntil" <= now() AT TIME ZONE 'UTC')
        AND d."id" <> ALL($runningIds::text[])
    ORDER BY COALESCE(d."nextAttemptAt", d."createdAt")
    LIMIT $limit::int
    FOR NO KEY UPDATE OF d SKIP LOCKED
), claimed AS (
    UPDATE "WebhookDelivery" d
    SET "status" = CASE WHEN due."failure" IS NULL THEN d."status" ELSE 'FAILED' END,
        "attempts" = d."attempts" + CASE WHEN due."failure" IS NULL THEN 1 ELSE 0 END,
        "responseStatus" = CASE WHEN due."failure" IS NULL THEN d."responseStatus" END,
        "errorMessage" = COALESCE(due."failure", d."errorMessage"),
        "lockedUntil" = CASE WHEN due."failure" IS NULL
            THEN now() AT TIME ZONE 'UTC' + $leaseMs::int * interval '1 millisecond' END
    FROM due
    WHERE d."id" = due."id"
    RETURNING d."id", d."attempts", d."event", d."payload", due."webhookUrl", due."failure"
)
SELECT "id", "attempts", "event", "payload", "webhookUrl" FROM claimed WHERE "failure" IS NULL
```

```sql
UPDATE "WebhookDelivery"
SET "status" = $status::text::"DeliveryStatus",
    "responseStatus" = $responseStatus::int,
    "errorMessage" = $errorMessage::text,
    "deliveredAt" = CASE WHEN $status::text = 'DELIVERED' THEN now() AT TIME ZONE 'UTC' END,
    "nextAttemptAt" = now() AT TIME ZONE 'UTC' + $retryInMs::int * interval '1 millisecond',
    "lockedUntil" = NULL
WHERE "id" = $id::text AND "attempts" = $attempts::int AND "status" = 'PENDING'
```

- [ ] **Step 7: Rewrite the processor tests in `tests/webhookDelivery.test.mjs`.** Keep all tests of the outcome, error texts, `sendWebhook`, `getRetryAfterMs` and `getNewDeliveries` unchanged. Replace the tests that use `setup` and `RetryError` with:
  - `A delivered webhook is saved as delivered`: update `{ status: 'DELIVERED', responseStatus: 204, errorMessage: null, retryInMs: null }`.
  - `A failed try waits 10, 20, 40 and 80 seconds, the fifth ends`: attempts 1 to 4 give `PENDING` with those `retryInMs`, attempt 5 gives `FAILED` with `null`.
  - `The next try waits for the larger of the backoff and Retry-After`: `getRetryDelay(1, 60_000)` is 60_000, `getRetryDelay(4, 60_000)` is 80_000.
  - `A final answer fails after one try`: 404 gives `FAILED`, `retryInMs` null.
  - `An unexpected error counts as unreachable`: a `send` that throws gives `PENDING` with `Could not reach the webhook`, and the text of the error appears nowhere.
  - `A result that could not be saved is saved later, not sent again`: `save` fails twice, then `send` was called once and `save` three times with the same update.

- [ ] **Step 8: Implement** the processor and `webhookWorker.ts`: a poller named `Webhook` with `WEBHOOK_CONCURRENCY` and `WEBHOOK_POLL_MS`. The processor sends once and passes the update to `saveUntilDone`.

- [ ] **Step 9: Run** `pnpm test`, `pnpm test:db`, `pnpm typecheck`, `pnpm build`. All exit 0. `git grep -nE 'addWebhooks|addChecks|checkLock\b' server` finds only the two old queue files. Commit: `feat: run checks and webhooks from PostgreSQL`.

---

### Task 3: Rate limits and mail

**Files:**
- Create: `server/utils/rateLimitStore.ts`, `server/queues/mailQueue.ts`, `server/utils/mailProcessor.ts`, `server/utils/smtpSend.ts`
- Modify: `server/utils/rateLimit.ts`, `server/utils/mailer.ts`, `server/utils/authTokens.ts`, `server/workers/mailWorker.ts`, `server/workers/processors/mail.ts`, `server/services/cleanup.ts`, `server/api/auth/register.post.ts`, `server/api/auth/forgot-password.post.ts`, `server/api/account/index.patch.ts`, `server/api/account/verification.post.ts`
- Test: `tests/mailProcessor.test.mjs`, `tests/smtpSend.test.mjs`, `tests/db/rateLimit.test.mjs`, `tests/db/mailQueue.test.mjs`

**Interfaces:**
- Consumes from Task 1: `SqlDb`, `startPoller`, `saveUntilDone`, the constants, `tests/db/helpers.mjs`.
- Produces for Task 4: `startMailWorker(): RunningWorker`, with an unchanged name.

```ts
// server/utils/rateLimitStore.ts
export function hitRateLimit(db: SqlDb, key: string, windowSeconds: number): Promise<{ count: number, retryAfter: number }>
export function deleteExpiredRateLimits(db: SqlDb): Promise<number>

// server/utils/authTokens.ts
export type MailType = AuthTokenType

// server/queues/mailQueue.ts
export interface ClaimedMail { id: string, type: MailType, userId: string, attempts: number }
export function addMail(db: SqlDb, type: MailType, userId: string): Promise<void>
export function claimMails(db: SqlDb, limit: number, runningIds: string[]): Promise<ClaimedMail[]>
export function finishMail(db: SqlDb, mail: ClaimedMail): Promise<boolean>
export function retryMail(db: SqlDb, mail: ClaimedMail, delayMs: number): Promise<boolean>

// server/utils/mailProcessor.ts
export function createMailProcessor(options: {
    process(mail: ClaimedMail): Promise<'done' | 'retry'>
    finish(mail: ClaimedMail): Promise<unknown>
    retry(mail: ClaimedMail, delayMs: number): Promise<unknown>
    saveRetryMs?: number
}): (mail: ClaimedMail) => Promise<void>

// server/utils/smtpSend.ts
export const MAIL_SEND_TIMEOUT_MS = 60_000
export function sendSmtpMail(smtpUrl: string, message: { from: string, to: string, subject: string, text: string, html?: string }, timeoutMs?: number): Promise<void>

// server/utils/mailer.ts
export function queueMail(db: SqlDb, type: MailType, userId: string): Promise<void>
```

- [ ] **Step 1: Write the failing tests in `tests/db/rateLimit.test.mjs`:**
  - `Hits are counted and the window does not move`: counts 1, 2, 3, and `expiresAt` stays the same.
  - `Parallel hits at the limit are all counted`: 50 parallel hits give the counts 1 to 50, each once, so exactly 20 of them are `<= 20`.
  - `Parallel hits at the end of a window start one new window`: move `expiresAt` into the past, 20 parallel hits give 1 to 20.
  - `The wait is never longer than the window`: 50 first hits on different keys with a window of 60, every `retryAfter` is 60 or 59.
  - `Keys do not affect each other`.
  - `Any login name can be counted`: a key with 100,000 characters and one with `\0` both give `count` 1, and the stored key matches `/^[0-9a-f]{64}$/`.
  - `Only expired rows are deleted`, also while the same key is being hit in parallel.
  - `Another time zone in the session changes nothing`: hits from `Asia/Tokyo` and `America/New_York` share one window.
  - `A store that is away rejects`: through a stopped proxy, `hitRateLimit` rejects.

- [ ] **Step 2: Implement.** `$key` is the SHA-256 hash of the key in hex. `LEAST` is needed because `TIMESTAMP(3)` can round up.

```sql
INSERT INTO "RateLimit" AS r ("key", "count", "expiresAt")
VALUES ($key::text, 1, now() AT TIME ZONE 'UTC' + $windowSeconds::int * interval '1 second')
ON CONFLICT ("key") DO UPDATE
SET "count" = CASE WHEN r."expiresAt" <= now() AT TIME ZONE 'UTC' THEN 1 ELSE r."count" + 1 END,
    "expiresAt" = CASE WHEN r."expiresAt" <= now() AT TIME ZONE 'UTC' THEN excluded."expiresAt" ELSE r."expiresAt" END
RETURNING "count",
    LEAST(ceil(extract(epoch FROM "expiresAt" - now() AT TIME ZONE 'UTC')), $windowSeconds::int)::int AS "retryAfter"
```

```sql
DELETE FROM "RateLimit" WHERE "expiresAt" <= now() AT TIME ZONE 'UTC'
```

`rateLimit(options)` keeps its signature and result. It calls `hitRateLimit(prisma, ...)` through `abortable` with `AbortSignal.timeout(RATE_LIMIT_TIMEOUT_MS)`, and `retryAfter` stays at least 1. `authRateLimit.ts` and `accountRateLimit.ts` do not change, so an error still becomes the `503`. Never call it inside a transaction. `runCleanup` gets the step `expired rate limits`.

- [ ] **Step 3: Write the failing tests for mail.** `tests/mailProcessor.test.mjs`:
  - `A sent mail is finished`, `A failed try waits 10 and 20 seconds, the third ends` (`retry` with 10_000 and 20_000, then `finish`), `An unexpected error is retried`, `A mail whose result could not be saved is not sent again` (`finish` fails twice: `process` once, `finish` three times).

  `tests/smtpSend.test.mjs`, with a `node:net` server on 127.0.0.1:
  - `A mail is sent`: the server receives the sender, the recipient and the text.
  - `A server that answers one line at a time is given up`: the server never finishes its greeting and sends `220-wait` every 50 ms. With `timeoutMs: 300` the call rejects with the code `EABORT` in less than 1 second, and the server sees the connection close.

  `tests/db/mailQueue.test.mjs`:
  - `Two claimers at once never get the same mail`: 40 jobs, 8 claimers of 5.
  - `A locked row is skipped without waiting`: a transaction on another connection holds `SELECT ... FOR UPDATE` on one of three due rows. The claim returns the other two within 1 second, and the third is claimed after the rollback.
  - `A mail that waits for its next try is not claimed`, `An expired lease is claimed again`, `An id that is still running is left out`.
  - `A late result does not end the newer try`: `finishMail` and `retryMail` of the first claim return `false` and the row stays.
  - `A mail that crashes the process each time ends after three tries`: three times claim and expire, then the next claim returns nothing and the row is gone.
  - `Deleting the user removes the mail`.
  - `A mail that is written in a transaction disappears with it`: insert through `addMail` on one client between `BEGIN` and `ROLLBACK`, no row.
  - `Another time zone in the session changes nothing`: a new mail is claimed at once and a delay of 10 s is 10 s, with `timezone: 'Asia/Tokyo'`.

- [ ] **Step 4: Implement `mailQueue.ts`.** `addMail` creates the id with `randomUUID()`. `finishMail` deletes and `retryMail` updates, both `WHERE "id" = $id::text AND "attempts" = $attempts::int`.

```sql
INSERT INTO "MailJob" ("id", "type", "userId", "createdAt")
VALUES ($id::text, $type::text::"AuthTokenType", $userId::text, now() AT TIME ZONE 'UTC')
```

```sql
WITH due AS MATERIALIZED (
    SELECT "id", "attempts"
    FROM "MailJob"
    WHERE ("runAt" IS NULL OR "runAt" <= now() AT TIME ZONE 'UTC')
        AND ("lockedUntil" IS NULL OR "lockedUntil" <= now() AT TIME ZONE 'UTC')
        AND "id" <> ALL($runningIds::text[])
    ORDER BY COALESCE("runAt", "createdAt")
    LIMIT $limit::int
    FOR NO KEY UPDATE SKIP LOCKED
), ended AS (
    DELETE FROM "MailJob" m USING due
    WHERE m."id" = due."id" AND due."attempts" >= $maxAttempts::int
)
UPDATE "MailJob" m
SET "attempts" = m."attempts" + 1,
    "lockedUntil" = now() AT TIME ZONE 'UTC' + $leaseMs::int * interval '1 millisecond'
FROM due
WHERE m."id" = due."id" AND due."attempts" < $maxAttempts::int
RETURNING m."id", m."type", m."userId", m."attempts"
```

```sql
UPDATE "MailJob"
SET "runAt" = now() AT TIME ZONE 'UTC' + $delayMs::int * interval '1 millisecond', "lockedUntil" = NULL
WHERE "id" = $id::text AND "attempts" = $attempts::int
```

- [ ] **Step 5: Implement the worker side.** `processMail` returns `'done'` when mail is not configured (it still logs that), when there is nothing to send, and after sending. It returns `'retry'` after a failed send, with the token deleted and the error code logged as today. `UnrecoverableError` goes. `sendMail` sends through `sendSmtpMail`, which keeps the three limits of 15 seconds per step and adds `signal: AbortSignal.timeout(timeoutMs)` to nodemailer's `sendMail`. The per step limits start again with every answer, so only this total keeps a send within the 120 second lease. nodemailer 11.4.1 closes the connection when the signal ends, and the try counts as failed. If the server accepted the mail just before that, a second copy can arrive. `mailWorker.ts` becomes a poller named `Mail` with `MAIL_CONCURRENCY` and `MAIL_POLL_MS`.

- [ ] **Step 6: Write the jobs where the change happens.** `queueMail` does nothing when `isMailAvailable()` is false.
  - `register.post.ts`: `user.create` and `await queueMail(tx, 'EMAIL_VERIFICATION', user.id)` in one `prisma.$transaction`. Hashing stays outside. A duplicate user still gives the 409.
  - `account/index.patch.ts`: `await queueMail(tx, ...)` as the last statement of the existing transaction.
  - `account/verification.post.ts`: `addMail(prisma, ...)` through `abortable` with `AbortSignal.timeout(2000)`, as long as the queue waited before. Failure and time limit both give the current 503 `The email could not be sent. Please try again later.` The insert itself is not cancelled. If it still succeeds later, the mail is sent although the answer was 503. That does no harm: a second request sends a second mail, each link works once until it expires, and the request already counted for the rate limit.
  - `forgot-password.post.ts`: still not awaited, so that the answer takes equally long for unknown addresses. A failure is logged as `[Mail] Could not queue PASSWORD_RESET`, as today.

- [ ] **Step 7: Run** `pnpm test`, `pnpm test:db`, `pnpm typecheck`, `pnpm build`. All exit 0. `git grep -nE "bullmq|getRedis|notificationsQueue" server/workers/mailWorker.ts server/workers/processors/mail.ts server/utils/rateLimit.ts server/utils/mailer.ts server/utils/authTokens.ts server/api/auth server/api/account` finds nothing. Commit: `feat: keep mails and rate limits in PostgreSQL`.

---

### Task 4: Remove Redis, update the texts, run it

**Files:**
- Modify: `server/plugins/monitoring.ts`, `server/api/health.get.ts`, `server/utils/monitoringLimits.ts`, `package.json`, `pnpm-lock.yaml`, `README.md`, `docs/api.md`, `docs/limits.md`, `.env.example`, `app/pages/index.vue`
- Delete: `server/queues/connection.ts`, `server/queues/monitoringQueue.ts`, `server/queues/notificationsQueue.ts`, `server/workers/startWorker.ts`, `server/utils/redis.ts`, `tests/queueNames.test.mjs`, `tests/monitoringLimits.test.mjs`

**Interfaces, consumed:** `startMonitoringWorker`, `startWebhookWorker`, `startMailWorker`, `startCleanupWorker`, each `(): RunningWorker`.

- [ ] **Step 1: Merge** the branches of Tasks 2 and 3. No conflict is expected. Run all four checks once before going on.

- [ ] **Step 2: Remove the rest.** The plugin starts the four workers unless the role is `web`, and on `close` closes them all. The schedulers, their timer and `isClosing` go. `/api/health` checks only `SELECT 1`, with the same time limit, body and status codes. Remove `SCAN_INTERVAL_MS`, `SCHEDULER_REFRESH_MS`, `SCHEDULER_RETRY_MS`, `QUEUE_TIMEOUT_MS` and `isDue`, whose rules are now covered by `tests/db/checkQueue.test.mjs`. Then `pnpm remove redis ioredis bullmq`.

- [ ] **Step 3: Update the texts.**
  - README: prerequisites and the sentence below them, step 2 and the variable table, the health sentence, "Web and worker" (only `DATABASE_URL` is shared, several workers share the database), the whole "Redis" section, the diagram and the paragraphs below it (due endpoints are looked for every second, a check starts about 1 second late at most unless many are waiting, the lease in the database), the technology table, a row for `pnpm test:db`, the project structure, and nine models with `MailJob` and `RateLimit`.
  - README, under "Updating": "When you update from a version that used Redis, stop the old version first, run the migration, then start the new one. Mails that were still waiting in Redis are lost, so request them again. Redis and `REDIS_URL` are no longer needed."
  - `docs/api.md`: `/api/health` is "State of the database". `docs/limits.md`: under Retention, expired rate limit counters are deleted as well, and only a hash of the name or address is stored.
  - `.env.example`: remove `REDIS_URL` and its comment. `app/pages/index.vue`: "MIT licensed. You need Node.js, pnpm and PostgreSQL."

- [ ] **Step 4: Check that nothing is left.** `git grep -niE 'redis|bullmq' -- . ':!docs/superpowers' ':!pnpm-lock.yaml'` finds only the README upgrade note. In `pnpm-lock.yaml`, `redis` and `bullmq` may appear only as optional peers of other packages, not under `importers`.

- [ ] **Step 5: Run** `pnpm install --frozen-lockfile`, `pnpm test`, `pnpm test:db`, `pnpm typecheck`, `pnpm build`. All exit 0. Commit: `feat: run without Redis`.

- [ ] **Step 6: Run the built server.** Use the private PostgreSQL server from above with a new database `vaxenping_run_test`, and scripts in the scratch directory that are not committed. Set the environment by hand and do not use `.env`: `DATABASE_URL`, `TRUSTED_PROXY_IP=127.0.0.1`, `HOST=127.0.0.1`, a free `PORT`, `SMTP_URL=smtp://127.0.0.1:<port>`, `MAIL_FROM`, `APP_URL`, and `REDIS_URL=redis://127.0.0.1:1` to show that it is ignored. Requests send `X-Real-IP: 127.0.0.1`. The fake SMTP server is a small `node:net` script that keeps the received mails and can delay its answer to `DATA` by 10 seconds, less than the 15 seconds after which a silent server is given up. All endpoint and webhook addresses are `https://example.com`.

  To kill a process in the middle of a check or webhook, start it with `node --import ./slow-dns.mjs .output/server/index.mjs`. That file wraps `Resolver.prototype.resolve4` and `resolve6` from `node:dns/promises` with a delay of 4 seconds. Wait until the row has a lease, then kill the process by its id with `taskkill /F /PID`.

  | Part | Expected |
  | --- | --- |
  | Role `all`: register, verify by mail, log in, add an endpoint with interval 5 and expected status `2xx` | The mail arrives once, checks follow each other every 5 to 7 seconds, `/api/health` is 200 |
  | Endpoint answers of GET list, GET one, POST and PATCH | No `checkLockToken` or `checkLockedUntil` |
  | Webhook on, exact expected status that does not match | One delivery with `attempts` 1 and a final status |
  | Manual check during a scheduled one | 409 `Endpoint is already being checked` |
  | Six wrong logins for one name | The sixth gives 429 with `Retry-After` |
  | `web` and `worker` as two processes | The web process claims nothing, the worker does the checks, webhooks and mails that the web process caused, and its pages answer 404 except `/api/health` |
  | Two `worker` processes with 50 endpoints for 2 minutes | No endpoint has two logs less than its interval minus 1 second apart |
  | Kill during a check, then start | A new log within timeout + 15 s + 5 s, lease cleared |
  | Kill during a webhook, then start | Finished within 75 s with `attempts` 2 |
  | Kill during a mail (`DATA` delayed), then start | Sent within 135 s, `MailJob` is empty |
  | Stop PostgreSQL for 30 s, then start it | Health and login 503, the process stays alive, no log flood, checks go on within 15 s without a restart |
  | Start the app while PostgreSQL is stopped | The process stays up and works once PostgreSQL is back |
  | Ctrl+C | The process ends within about 10 seconds |

  Report each row with what was seen. A failure goes back to the owner of the code as a fix with a test, not as a change to this table.

- [ ] **Step 7: Clean up.** Stop your own processes by id, stop the private server and delete its folder. `git status` shows no leftover files.
