# Finish the Roadmap Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish every open README roadmap item: queued checks, webhooks, settings, endpoint editing, mail, accounts, admin and interface quality.

**Architecture:** A BullMQ `scan` job finds due endpoints in PostgreSQL and queues one check each. A check saves its result and webhook deliveries in one transaction, and a second queue sends webhooks and mail. One build runs as web, worker or both.

**Tech Stack:** Nuxt 4.7, Nuxt UI 4.13, Prisma 7, PostgreSQL, Redis, BullMQ 6, ioredis 6, nodemailer, Zod 4.

**Spec:** `docs/superpowers/specs/2026-12-30-finish-roadmap-design.md`

## Global Constraints

- pnpm. No new dependencies except `bullmq@^6.9.0`, `ioredis@^6.2.0`, `nodemailer` and `@types/nodemailer`. All are installed in Task 1. No other task changes `pnpm-lock.yaml`.
- 4 spaces, no semicolons, single quotes, no comments unless a non-obvious "why" makes one essential.
- Relative imports inside `server/`, `#shared/...` for shared code.
- Tests are `node --test tests/*.test.mjs` and import `.ts` files directly. A tested file must not use Nitro or Nuxt auto-imports, `#shared` value imports or the Prisma client. Relative value imports in a tested file need the `.ts` extension (`allowImportingTsExtensions` is on). `import type` is always fine.
- UI copy in English. Primary red, zinc neutral, `i-lucide-*` icons only, no emoji, gradients, glow or glass, no needless cards, badges or explanatory text. Must work in light and dark mode and at 375 px. UI tasks load the `impeccable:impeccable` skill if it is available and check the result in the browser.
- Every API route: `requireSession`, queries scoped by `userId`, zod validation, `createError({ statusCode, statusMessage })`, and `if (isError(error)) throw error` before the generic 500. Exceptions are only the public routes named in this plan.
- Never log webhook URLs, tokens or mail links. The only exception is the mail link in development without mail settings.
- Keep `nitro.inlineDynamicImports: true`. Never edit applied migrations.
- `.env` belongs to this worktree (database `api_monitor_wt`, Redis db 1). Never print its values.
- BullMQ job ids and queue names must not contain `:`.
- Conventional commits in English, ending with the line `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
- Each task ends with `pnpm test`, `pnpm typecheck` (no new errors) and `pnpm build` passing. Parallel tasks change only files they own.

## Review Focus

1. **An endpoint is edited or deleted while its check runs:** the old result must not be saved or notified. Test in Task 1.
2. **An endpoint has a very long URL or markup in its name:** Discord and Slack must still accept the message, and nobody gets pinged. Test in Task 2.
3. **An endpoint has an interval, timeout or status code outside the select lists:** renaming it must not change that value. Test in Task 3.
4. **More than 100 endpoints are selected:** pause and delete must handle all of them despite the 100-id cap. Test in Task 3.
5. **A user types their email in another case, or it contains `_`:** password reset must find that account and no other. Test in Task 4.

## Order and ownership

| Task | Depends on | Runs beside |
| --- | --- | --- |
| 1 Foundation | none | none |
| 2 Webhooks and settings API | 1 | 3, 4 |
| 3 Endpoint and dashboard UI | 1 | 2, 4 |
| 4 Mail and accounts | 1 | 2, 3 |
| 5 Settings UI | 2, 3 | 6 |
| 6 Admin | 4 | 5 |
| 7 Quality and README | all | none |

Shared touch points, and who settles them:

- **Notifications queue:** Task 1 writes the job map, the registry and one stub file per job. Task 2 replaces only `processors/webhook.ts`, Task 4 only `processors/mail.ts`.
- **`authRateLimit.ts`:** Task 1 exports `enforceRateLimit` and `getClientIP`. Tasks 2 and 4 call them from their own files.
- **`AppHeader.vue`:** Task 3 also adds the titles for the account and admin pages.
- **`server/services/monitoring.ts`:** after Task 1 only Task 2 changes it.
- **`app/composables/useAuth.ts`, `app/types/auth.ts`, `shared/schemas/auth.ts`:** Task 4 only.
- **`README.md`:** Task 7 only.

---

### Task 1: Schema, queue, worker and checks

**Files:**
- Create: `prisma/migrations/20261230120000_finish_roadmap/migration.sql`, `shared/utils/settings.ts`, `shared/utils/expectedStatus.ts`, `server/queues/connection.ts`, `server/queues/monitoringQueue.ts`, `server/queues/notificationsQueue.ts`, `server/workers/monitoringWorker.ts`, `server/workers/notificationsWorker.ts`, `server/workers/processors/{index,webhook,mail}.ts`, `server/services/cleanup.ts`, `server/api/health.get.ts`, `server/utils/{monitoringLimits,monitoringRole,abortable,throttledLog,mapWithConcurrency,checkLock,checkGuard,publicFetch}.ts`, `.env.example`
- Modify: `prisma/schema.prisma`, `server/generated/prisma/**` (generated), `package.json`, `pnpm-lock.yaml`, `server/plugins/monitoring.ts`, `server/services/monitoring.ts`, `server/utils/{checkEndpointV2,validateTargetUrl,endpointSchema,logRetention,authRateLimit}.ts`, `server/api/check.post.ts`, `server/api/endpoints/[id]/check.post.ts`, `server/api/endpoints/[id].patch.ts`
- Delete: `server/plugins/logRetention.ts`
- Test: `tests/{expectedStatus,monitoringLimits,monitoringRole,abortable,throttledLog,mapWithConcurrency,checkGuard,publicFetch}.test.mjs`, rewrite `tests/logRetention.test.mjs`

**Interfaces — Produces:**

```ts
// shared/utils/settings.ts
export const retentionDays = [7, 14, 30, 90] as const
export interface Settings {
    defaultInterval: number, defaultTimeout: number, autoMonitoring: boolean
    logRetentionDays: number
    webhookEnabled: boolean, webhookUrl: string | null
    notifyOffline: boolean, notifyRecovered: boolean, notifySlow: boolean, slowThresholdMs: number
}
export const defaultSettings: Settings

// shared/utils/expectedStatus.ts
export const expectedStatusPattern = /^(2xx-3xx|2xx|[2-5]\d{2})$/
export function isExpectedStatus(statusCode: number, expected: string): boolean

// server/queues/notificationsQueue.ts
export interface NotificationJobs {
    webhook: { deliveryId: string }
    mail: { type: 'PASSWORD_RESET' | 'EMAIL_VERIFICATION', userId: string }
}
export type NotificationProcessor<N extends keyof NotificationJobs> =
    (data: NotificationJobs[N], attempt: { number: number, isLast: boolean }) => Promise<void>
export async function addNotification<N extends keyof NotificationJobs>(name: N, data: NotificationJobs[N]): Promise<void>

// server/workers/processors/webhook.ts and mail.ts
export const processWebhook: NotificationProcessor<'webhook'>
export const processMail: NotificationProcessor<'mail'>

// server/utils
export async function enforceRateLimit(event: H3Event, key: string, limit: number, windowSeconds: number): Promise<void>
export function getClientIP(event: H3Event): string
export function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T>
export function createThrottledLog(intervalMs?: number, log?: (message: string) => void, now?: () => number): (message: string) => void
export function publicFetch(url: string, options: {
    method: 'GET' | 'HEAD' | 'POST', timeoutMs: number
    headers?: Record<string, string>, body?: string, httpsOnly?: boolean
}): Promise<{ statusCode: number }>
export function getCheckGuard(endpoint: { id: string, url: string, method: HttpMethod, expectedStatus: string })
```

- [ ] **Step 1: Record the baseline.** Run `node --test tests/*.test.mjs` (49 pass), `pnpm exec nuxt typecheck` and `pnpm build`. Typecheck is known to crash with `ERR_PACKAGE_PATH_NOT_EXPORTED`, because `vue-tsc` does not support TypeScript 7. Set `typescript` to `^6.0.3`, run `pnpm install` and typecheck again. Put the result of all three and the list of type errors per file in the task report. Fix errors only in files this task touches. The rest goes to Task 7.
- [ ] **Step 2: Scripts.** Add `"test": "node --test tests/*.test.mjs"` and `"typecheck": "nuxt typecheck"`. Commit `chore: make type checking run`.
- [ ] **Step 3: Install** `bullmq@^6.9.0 ioredis@^6.2.0 nodemailer` and dev `@types/nodemailer`. Commit `chore: add queue and mail dependencies`.
- [ ] **Step 4: Schema.** Add to `schema.prisma`:

```prisma
enum WebhookEvent { ENDPOINT_OFFLINE ENDPOINT_RECOVERED ENDPOINT_SLOW }
enum DeliveryStatus { PENDING DELIVERED FAILED }
enum AuthTokenType { PASSWORD_RESET EMAIL_VERIFICATION }
```

(one value per line in the file) and:
  - `Endpoint`: `expectedStatus String @default("2xx-3xx")`, `statusChangedAt DateTime?`, `isSlow Boolean @default(false)`, `deliveries WebhookDelivery[]`
  - `User`: `settings UserSettings?`, `deliveries WebhookDelivery[]`, `authTokens AuthToken[]`
  - `UserSettings`: `userId String @id`, user relation with cascade, the fields of `Settings` with the defaults 60, 5000, true, 30, false, null, true, true, false, 1000, `createdAt`, `updatedAt`
  - `WebhookDelivery`: `id` uuid, `userId` (cascade), `endpointId String?` (`onDelete: SetNull`), `event`, `payload Json`, `status @default(PENDING)`, `attempts Int @default(0)`, `responseStatus Int?`, `errorMessage String?`, `createdAt`, `deliveredAt DateTime?`, `@@index([userId, createdAt])`, `@@index([status, createdAt])`, `@@index([endpointId])`
  - `AuthToken`: `id` uuid, `userId` (cascade), `type`, `tokenHash @unique`, `expiresAt`, `createdAt`, `@@index([userId])`, `@@index([expiresAt])`
- [ ] **Step 5: Migration.** `pnpm prisma migrate deploy`, then write the output of `pnpm prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` to the new `migration.sql` (UTF-8 without BOM, SQL only, additive only). Then `pnpm prisma migrate deploy` and `pnpm prisma generate`. Running the diff again must give an empty migration. Commit `feat: add settings, webhook delivery and token tables`.
- [ ] **Step 6: Write failing tests:**

```js
// expectedStatus
[[200, '2xx-3xx', true], [302, '2xx-3xx', true], [404, '2xx-3xx', false], [302, '2xx', false], [204, '2xx', true], [401, '401', true], [200, '401', false]]
    .forEach(([code, expected, result]) => assert.equal(isExpectedStatus(code, expected), result))
// monitoringLimits: isDue({ lastCheckAt, interval }, now)
assert.equal(isDue({ lastCheckAt: null, interval: 60 }, now), true)
assert.equal(isDue({ lastCheckAt: new Date(now - 60_000), interval: 60 }, now), true)
assert.equal(isDue({ lastCheckAt: new Date(now - 59_999), interval: 60 }, now), false)
// monitoringRole
assert.equal(getMonitoringRole(undefined), 'all'); assert.equal(getMonitoringRole(''), 'all'); assert.equal(getMonitoringRole('worker'), 'worker')
assert.throws(() => getMonitoringRole('Workers'), /MONITORING_ROLE must be all, web or worker/)
// abortable
await assert.rejects(abortable(new Promise(() => {}), AbortSignal.timeout(10)), { name: 'TimeoutError' })
assert.equal(await abortable(Promise.resolve(1), AbortSignal.timeout(1000)), 1)
// throttledLog: three calls at 0, 59_999 and 60_000 ms log twice
// mapWithConcurrency: 12 items, limit 5: results keep their order, never more than 5 run at once, a rejection rejects
// logRetention
assert.equal(getRetentionCutoff(new Date('2026-12-30T00:00:00Z'), 7).toISOString(), '2026-12-23T00:00:00.000Z')
// checkGuard (Review Focus 1)
assert.deepEqual(getCheckGuard(endpoint), { id, url, method, expectedStatus })
assert.equal(shouldResetCheck(stored, { ...stored, name: 'New' }), false)
assert.equal(shouldResetCheck(stored, { url: 'https://other.example' }), true) // same for method and expectedStatus
// publicFetch
await assert.rejects(publicFetch('https://127.0.0.1/', { method: 'GET', timeoutMs: 1000 }), { message: 'IP address is not allowed' })
await assert.rejects(publicFetch('http://example.com/', { method: 'POST', timeoutMs: 1000, httpsOnly: true }), { message: 'Invalid URL protocol' })
```

- [ ] **Step 7: Implement the pure helpers.** `monitoringLimits.ts` also exports `SCAN_INTERVAL_MS = 5000`, `CLEANUP_INTERVAL_MS = 3_600_000`, `CHECK_CONCURRENCY = 10`, `MANUAL_CHECK_CONCURRENCY = 5`, `NOTIFICATION_CONCURRENCY = 5`, `LOCK_GRACE_MS = 15_000`, `QUEUE_TIMEOUT_MS = 2000`, `SINGLE_CHECK_LIMIT = { limit: 30, windowSeconds: 60 }`, `CHECK_ALL_LIMIT = { limit: 6, windowSeconds: 60 }`, `MAX_BULK_IDS = 100`. `checkGuard.ts` also exports `shouldResetCheck(stored, body): boolean`. `getRetentionCutoff(now: Date, days: number)`; delete `createCleanupRun` and the constants beside it. Run the tests, expect PASS.
- [ ] **Step 8: `publicFetch` and `checkEndpointV2`.** Move the pinned `Agent` and `fetch` out of `checkEndpointV2`. One `AbortSignal.timeout(timeoutMs)` covers both `abortable(validateTargetUrl(url), signal)` and the request. `redirect: 'manual'`, cancel the body, destroy the agent in `finally`. `checkEndpointV2` takes `expectedStatus: string` as a new option, keeps its error texts and its GET/HEAD rule, and uses `isExpectedStatus`. Commit `feat: check endpoints against an expected status`.
- [ ] **Step 9: Connection.** `connection.ts` exports `createQueueConnection(): Redis`: `new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: null, retryStrategy: times => Math.min(times * 1000, 20_000) })`, so ioredis reads the db number from the URL. A missing `REDIS_URL` throws `REDIS_URL is not configured`. Every connection, queue and worker gets an `error` listener that shares one `createThrottledLog(60_000)` and logs `[Queue] Redis connection error` without details. Pass the client instance to BullMQ, never a URL or options: BullMQ's ESM build cannot load ioredis itself. BullMQ does not close a client it was given, so the `close` functions must.
- [ ] **Step 10: Queues.** Both are created on first use and export a close function (`closeMonitoringQueue`, `closeNotificationsQueue`). Every `add` goes through `abortable(..., AbortSignal.timeout(QUEUE_TIMEOUT_MS))`, because BullMQ waits without limit while Redis is down.
  - `api-monitor-checks`: `addChecks(ids: string[])` uses `addBulk` with job id `check-${id}`, `priority: 1`, `removeOnComplete: true`, `removeOnFail: true`. `startSchedulers()` calls `upsertJobScheduler('scan', { every: SCAN_INTERVAL_MS }, …)` and the same for `cleanup`, and adds one `cleanup` job with id `cleanup-start`. Jobs without a priority run before those with one, so `scan` overtakes the backlog.
  - `api-monitor-notifications`: `webhook` has job id = delivery id, 5 attempts, exponential backoff 10 s. `mail` has 3 attempts, exponential backoff 10 s. Both are removed on completion and failure.
- [ ] **Step 11: Processor registry.** `processors/index.ts` exports `processors: { [N in keyof NotificationJobs]: NotificationProcessor<N> }` from the two stub files. Each stub throws `new UnrecoverableError('Not implemented')`. `notificationsWorker.ts` calls the entry for `job.name` with `{ number: job.attemptsMade + 1, isLast: job.attemptsMade + 1 >= (job.opts.attempts ?? 1) }`. Later tasks change only their own stub.
- [ ] **Step 12: Check lock.** `checkLock.ts`: `acquireCheckLock(endpointId, ttlMs): Promise<string | null>` with the existing `getRedis()`, `SET check-lock:<id> <random token> NX PX`, and `releaseCheckLock(endpointId, token): Promise<void>` with a Lua compare-and-delete. A failed release is ignored, because the key expires.
- [ ] **Step 13: `monitorEndpoint(id, userId?)`.** Replace the `Set` with the lock (TTL `timeout + LOCK_GRACE_MS`): null gives 409 `Endpoint is already being checked`, a Redis error gives 503 `Service temporarily unavailable`. Save in an interactive transaction: `updateMany` with `where: getCheckGuard(endpoint)`, setting `status`, `lastCheckAt`, and `statusChangedAt` when the status changed. Count 0 means no log row and 409 `Endpoint changed during the check. Please try again.`
- [ ] **Step 14: Worker.** `startMonitoringWorker()` and `startNotificationsWorker()` return `{ close(): Promise<void> }`.
  - `scan` selects due ids with `$queryRaw`: join `User`, `NOT e."isPaused" AND u."isActive" AND (e."lastCheckAt" IS NULL OR e."lastCheckAt" + e."interval" * interval '1 second' <= ${now})`, `ORDER BY e."lastCheckAt" ASC NULLS FIRST LIMIT 1000`. Then `addChecks`. It also re-adds up to 100 `PENDING` deliveries created more than 60 s ago.
  - `check` loads `isPaused`, `lastCheckAt`, `interval` and `user.isActive`, returns unless active and `isDue`, then calls `monitorEndpoint`. It ignores 404 and 409. Other failures log the endpoint id only.
  - `cleanup` runs `runCleanup(now: Date)` from `cleanup.ts`: for each value of `retentionDays` a `checkLog.deleteMany` for users with that setting (users without a row count as 30), then deliveries older than 30 days, sessions and tokens with `expiresAt < now`. One failing step must not stop the others.
- [ ] **Step 15: Plugin.** `server/plugins/monitoring.ts` reads the role and starts the workers and schedulers unless it is `web`. If Redis is down at start, `startSchedulers` is retried every 5 s until it works. For `worker`, `nitroApp.h3App.stack.unshift({ route: '/', handler })` returns 404 for every path except `/api/health`. A normal middleware runs after Nitro's static files, and the `request` hook swallows errors. The `close` hook waits up to 10 s for running jobs, then closes workers, queues and connections.
- [ ] **Step 16: Routes.**
  - `health.get.ts` (public): `SELECT 1` and `PING`, each with a 2 s limit, `{ status: 'ok' | 'error', role }`, 200 or 503, `Cache-Control: no-store`.
  - `[id]/check.post.ts`: `enforceRateLimit(event, 'check:one:<userId>', …)`, then `monitorEndpoint(id, session.userId)`.
  - `check.post.ts`: `check:all:<userId>`, `mapWithConcurrency(items, limit, run)` with 5, leave out 409 results, add the usual error handling.
  - `[id].patch.ts`: when `shouldResetCheck`, also set `status: 'PENDING'`, `lastCheckAt: null`, `isSlow: false`, `statusChangedAt: null`.
  - `endpointSchema.ts`: optional `expectedStatus` with `expectedStatusPattern`, `.max(MAX_BULK_IDS)` on both id lists.
- [ ] **Step 17: `.env.example`** with placeholders and one short comment each: `DATABASE_URL`, `REDIS_URL`, `TRUSTED_PROXY_IP`, `MONITORING_ROLE`, `SMTP_URL`, `MAIL_FROM`, `APP_URL`.
- [ ] **Step 18: Verify by hand.** `pnpm dev`: an endpoint is checked on its interval, two simultaneous manual checks give one 200 and one 409, the 31st check in a minute gives 429 with `Retry-After`. Built server with `MONITORING_ROLE=worker`: `/api/health` 200, `/login` and `/favicon.ico` 404. Point `REDIS_URL` at a closed port: the server stays up, health gives 503, at most one queue error a minute.
- [ ] **Step 19: Commit** `feat: run checks through a queue with a separate worker role`.

---

### Task 2: Webhooks, settings API and CSV export

**Files:**
- Create: `shared/schemas/settings.ts`, `server/utils/{statusEvents,webhookMessage,webhookDelivery,csv,userSettings}.ts`, `server/services/webhooks.ts`, `server/api/settings/index.get.ts`, `server/api/settings/index.patch.ts`, `server/api/settings/webhook/test.post.ts`, `server/api/settings/webhook/deliveries.get.ts`, `server/api/logs/export.get.ts`
- Modify: `server/services/monitoring.ts`, `server/workers/processors/webhook.ts`
- Test: `tests/{statusEvents,webhookMessage,webhookDelivery,csv,settingsSchema}.test.mjs`

**Interfaces:**
- Consumes from Task 1: `Settings`, `defaultSettings`, `retentionDays`, `publicFetch`, `addNotification`, `NotificationProcessor`, `enforceRateLimit`.
- Produces:

```ts
// shared/schemas/settings.ts
export const settingsSchema        // full Settings; webhookEnabled without a URL is an error on webhookUrl
export const settingsPatchSchema   // strict partial, no cross-field rule
export const webhookTestSchema     // { url }
// server/utils/statusEvents.ts
type WebhookEvent = 'ENDPOINT_OFFLINE' | 'ENDPOINT_RECOVERED' | 'ENDPOINT_SLOW'
export function getStatusEvents(input: {
    previousStatus: CheckStatus, status: 'ONLINE' | 'OFFLINE', wasSlow: boolean
    responseTime: number | null, settings: Settings
}): { events: WebhookEvent[], isSlow: boolean }
// server/utils/webhookMessage.ts
export interface WebhookPayload {
    endpoint: { id: string, name: string, url: string, method: string }
    check: { status: string, previousStatus: string, statusCode: number | null, responseTime: number | null
        error: string | null, checkedAt: string, downtimeMs?: number, thresholdMs?: number }
}
export function getWebhookProvider(url: string): 'discord' | 'slack' | 'generic'
export function buildWebhookMessage(provider, event: WebhookEvent | 'TEST', payload: WebhookPayload | null, sentAt: Date): object
```

  Routes: `GET` and `PATCH /api/settings` return `Settings`. `POST /api/settings/webhook/test` returns `{ success: true }`. `GET /api/settings/webhook/deliveries` returns `{ id, event, status, attempts, responseStatus, errorMessage, createdAt, deliveredAt, endpointName }[]`. `GET /api/logs/export` returns a CSV download.

- [ ] **Step 1: Write failing tests:**

```js
// statusEvents, settings = all events on, webhook on, threshold 1000
// [previousStatus, status, wasSlow, responseTime] -> [events, isSlow]
[['PENDING', 'OFFLINE', false, 50], ['ENDPOINT_OFFLINE'], false]
[['ONLINE', 'OFFLINE', true, 5000], ['ENDPOINT_OFFLINE'], false]
[['OFFLINE', 'OFFLINE', false, 50], [], false]
[['OFFLINE', 'ONLINE', false, 50], ['ENDPOINT_RECOVERED'], false]
[['OFFLINE', 'ONLINE', false, 1000], ['ENDPOINT_RECOVERED', 'ENDPOINT_SLOW'], true]
[['ONLINE', 'ONLINE', false, 1000], ['ENDPOINT_SLOW'], true]
[['ONLINE', 'ONLINE', true, 2000], [], true]
[['ONLINE', 'ONLINE', true, 999], [], false]
[['PENDING', 'ONLINE', false, 5000], [], false]
// notifySlow off: ONLINE at 5000 ms -> [], false. notifyOffline off: no offline event
// webhookEnabled false or webhookUrl null: no events, isSlow still tracked

// webhookMessage
getWebhookProvider: 'https://discord.com/api/webhooks/1/a', 'https://ptb.discord.com/api/webhooks/1/a', 'https://canary.discordapp.com/api/webhooks/1/a' -> 'discord'
    'https://discord.com/other', 'https://discord.com.evil.example/api/webhooks/1/a' -> 'generic'; 'https://hooks.slack.com/services/x' -> 'slack'
Discord: embeds[0].title is 'Production API is down' | 'Production API is back up' | 'Production API is slow'
    allowed_mentions deepEquals { parse: [] }; timestamp === payload.check.checkedAt; color 0xef4444 | 0x22c55e | 0xeab308
Discord recovered with downtimeMs 3_720_000 has a field { name: 'Downtime', value: '1h 2m', inline: true }; without downtimeMs no such field
Slack: name 'A <b> & c' appears as 'A &lt;b&gt; &amp; c' in text and blocks
Generic: deepEquals { event: 'endpoint.offline', endpoint, check, sentAt }; TEST gives { event: 'test', endpoint: null, check: null, sentAt }
// Review Focus 2: name '@everyone **x**' and a 5000-character URL
    Discord title <= 256, description <= 4096, no embeds[0].url above 2048; every Slack header <= 150, section text <= 3000, field <= 2000

// webhookDelivery
getDeliveryOutcome({ statusCode: 204 }) 'delivered'; 408, 429, 500, 503 'retry'; 301, 400, 401, 404 'failed'
getDeliveryOutcome({ error: 'fetch failed' }) and 'Request timeout' 'retry'; 'IP address is not allowed', 'URL port is not allowed' 'failed'
getDeliveryError({ statusCode: 404 }) 'The webhook answered with HTTP 404'; an unknown error text gives 'Could not reach the webhook'

// csv
toCsvRow(['a', null, 5]) === 'a,,5\r\n'; toCsvRow(['say "hi", ok\nx']) === '"say ""hi"", ok\nx"\r\n'
for (const start of ['=', '+', '-', '@', '\t', '\r']) the cell starts with "'" (after an opening quote, if quoted)

// settingsSchema
defaultSettings parses; { ...defaultSettings, webhookEnabled: true } fails with path ['webhookUrl']
webhookUrl 'http://example.com' fails; '  ' becomes null; logRetentionDays 0 and 31 fail; slowThresholdMs 0 and 30001 fail
settingsPatchSchema rejects unknown keys and accepts {}
```

- [ ] **Step 2: Run** `pnpm test`, expect the new files to FAIL.
- [ ] **Step 3: Implement the pure files.** Bounds: interval 5–86400, timeout 1000–30000, threshold 1–30000, URL at most 2048 characters. `shared/schemas/settings.ts` imports `../utils/settings.ts` with a relative path so that the test can load it. Discord fields are Reason, Status code, Response time, Downtime, without empty ones. The test message title is `API Monitor test message`. Escape for Slack before cutting, and do not cut through an entity. Run tests, expect PASS. Commit `feat: add webhook messages and status events`.
- [ ] **Step 4: Outbox.** `getUserSettings(userId): Promise<Settings>` merges the row over `defaultSettings`. In the transaction of `monitorEndpoint`, compute `getStatusEvents`, save `isSlow`, and create one `WebhookDelivery` per event. `error` is `getCheckErrorMessage(...)`. `downtimeMs` is `checkedAt - statusChangedAt` for recovered, left out when unknown. `thresholdMs` is for slow only. After the commit call `addNotification('webhook', …)` per delivery. A failure there is logged through a throttled log and does not fail the check, because the scan adds it again.
- [ ] **Step 5: Processor.** `services/webhooks.ts`: `sendWebhook(url, event, payload): Promise<{ outcome: 'delivered' | 'retry' | 'failed', statusCode: number | null, error: string | null }>` using `publicFetch` with `httpsOnly`, 10 s, `Content-Type: application/json` and `User-Agent: api-monitor`. `processWebhook`: return if the row is gone or not `PENDING`. If the webhook is off or has no URL, save `FAILED` with `Webhook is turned off`. Save `attempts`, `responseStatus` and `errorMessage` after each try. `retry` throws a plain error until `attempt.isLast`, then saves `FAILED`. No error text or log contains the URL.
- [ ] **Step 6: Settings routes.** `PATCH` merges stored values, defaults and body, parses the result with `settingsSchema` (400 with `data: { field: 'webhookUrl' }` for a missing URL), runs `getTargetUrlProblem` on a changed URL (400 with the text from `getCheckErrorMessage` and the same `data`), then upserts. The test route: `enforceRateLimit('webhook-test:<userId>', 5, 60)`, the same URL rules, one try, and 502 with `getDeliveryError` on failure. Deliveries: last 10, newest first, name from the payload.
- [ ] **Step 7: Export route.** Columns `checkedAt,name,url,status,statusCode,responseTime,errorMessage`, ISO times, public error texts. An async generator reads 1000 rows at a time, ordered by `checkedAt desc, id desc`, continuing with `checkedAt < last OR (checkedAt = last AND id < lastId)`. Do not use a Prisma cursor: it returns nothing once the cleanup deleted its row. Headers `text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="api-monitor-logs-YYYY-MM-DD.csv"`, `Cache-Control: no-store`. Starts with `\uFEFF`.
- [ ] **Step 8: Verify by hand** against an https request-capture address of your own or a temporary local override that is not committed: offline and recovered arrive once each, a 404 receiver fails after one try, a 500 receiver ends as `FAILED` with 5 attempts. The CSV opens in a spreadsheet with correct umlauts.
- [ ] **Step 9: Commit** `feat: send webhook notifications` (outbox, processor) and `feat: add settings and log export routes`.

---

### Task 3: Endpoint and dashboard UI

**Files:**
- Create: `app/utils/{normalizeUrl,endpointStatus,endpointOptions,chunk}.ts`, `app/types/endpoint.ts`, `app/components/endpoints/EndpointForm.vue`, `app/components/shared/EndpointStatusBadge.vue`, `app/components/layout/AppSearch.vue`
- Modify: `app/components/endpoints/{AddEndpointModal,EditEndpointModal,DeleteEndpointModal}.vue`, `app/components/common/DataTable.vue`, `app/components/layout/AppHeader.vue`, `app/components/monitoring/MonitoringCard.vue`, `app/components/monitoring/details/EndpointDetailsHeader.vue`, `app/components/dashboard/RecentActivity.vue`, `app/composables/{useEndpointActions,useEndpoints,useFilters,useLogList}.ts`, `app/layouts/default.vue`, `app/pages/(app)/{dashboard,endpoints/index,logs/index,monitoring/index,monitoring/[id]}.vue`, `server/api/logs/index.get.ts`, `server/services/logStats.ts`, `server/utils/logAggregates.ts`
- Test: `tests/{normalizeUrl,endpointStatus,endpointOptions,chunk}.test.mjs`

**Interfaces:**
- Consumes from Task 1: `expectedStatus` on endpoints and in `POST`/`PATCH`, 429 and 409 answers.
- Produces:

```ts
// app/types/endpoint.ts
export interface EndpointFormState { name: string, url: string, method: 'GET' | 'HEAD', interval: number, timeout: number, expectedStatus: string, enabled: boolean }
// app/utils/endpointOptions.ts
export const intervalOptions, timeoutOptions: { label: string, value: number }[]
export const expectedStatusOptions: { label: string, value: string }[]
export function withCurrentOption<T extends string | number>(options: { label: string, value: T }[], value: T, format: (value: T) => string): { label: string, value: T }[]
export function createEndpointForm(defaults?: { interval: number, timeout: number, enabled: boolean }): EndpointFormState
// app/utils/endpointStatus.ts
export type DisplayStatus = 'ONLINE' | 'OFFLINE' | 'PENDING' | 'PAUSED'
export function getDisplayStatus(endpoint: { status: string, isPaused?: boolean }): DisplayStatus
```

  `EndpointForm` has `v-model` (`EndpointFormState`) and the prop `urlError?: string`. `EditEndpointModal` keeps `v-model:open` and `endpointId`.

- [ ] **Step 1: Write failing tests:**

```js
normalizeUrl(' example.com ') === 'https://example.com'; normalizeUrl('http://a.b') === 'http://a.b'; normalizeUrl('ftp://a.b') === 'ftp://a.b'
getDisplayStatus({ status: 'ONLINE', isPaused: true }) === 'PAUSED'; ({ status: 'PENDING' }) === 'PENDING'; ({ status: 'OFFLINE', isPaused: false }) === 'OFFLINE'
// Review Focus 3
withCurrentOption(intervalOptions, 45, formatInterval) contains { label: '45 seconds', value: 45 }, sorted by value; for 60 it returns the list unchanged
withCurrentOption(expectedStatusOptions, '418', String) ends with { label: '418', value: '418' }
expectedStatusOptions.map(o => o.value) deepEquals ['2xx-3xx', '2xx', '200', '201', '204', '301', '302', '401', '403']
// Review Focus 4
chunk(ids of length 250, 100).map(c => c.length) deepEquals [100, 100, 50]; chunk([], 100) deepEquals []
```

- [ ] **Step 2: Run, expect FAIL. Implement the utils, expect PASS.** Interval options 30, 60, 300, 1800 seconds; timeouts 5000, 10000, 15000, 30000 ms; `formatInterval` is exported beside them. Labels `2xx or 3xx` and `2xx only`.
- [ ] **Step 3: Shared form.** `EndpointForm` holds the fields both modals have now plus Expected status, with labels in one style. Both modals normalise the URL and show a server error with `data.field === 'url'` under the field. `updateEndpoint` returns `{ success: boolean, urlError?: string }` like `addEndpoint`. Failure toasts of check, update and delete show the server's `statusMessage`, so the 429 text is visible.
- [ ] **Step 4: Bulk actions** send ids in chunks of 100, add up the counts, and refresh once at the end even when a chunk fails.
- [ ] **Step 5: Edit entry points.** Table row menu, card menu, and an Edit button in the detail header. `MonitoringCard` menu: Check now (off while paused), View details, Edit, Pause or Resume, Delete with `DeleteEndpointModal`. Commit `feat: edit endpoints from the interface`.
- [ ] **Step 6: Names and states.** Name first, URL second in `DataTable`, card, detail header, `RecentActivity`, logs and the delete dialog. `GET /api/logs` items get `name` and `errorMessage` (through `getCheckErrorMessage`), and `LogSummary.recent` gets `name`. `EndpointStatusBadge` with `DisplayStatus` replaces the badge code everywhere. A `Paused` filter; Online, Offline and Pending leave paused endpoints out, in `useFilters` and in the counts of `useEndpoints`. The logs table shows the error under the status.
- [ ] **Step 7: Logs route.** Search matches URL or name with `escapeLike`. The counts use search and range, not status. Commit `feat: show endpoint names, paused state and failure reasons`.
- [ ] **Step 8: Search palette.** `AppSearch` wraps `UDashboardSearch` with `:color-mode="false"` and two groups: endpoints (label name, suffix URL, to `/monitoring/<id>`) and pages. It sits in `default.vue`. `UDashboardSearchButton` replaces the dashboard input. `AppHeader`: `i-lucide-play` for both play icons, the 429 text in the toast, and titles for `/account` "My account", `/account/security` "Security & sessions" and `/admin/users` "Users".
- [ ] **Step 9: Verify in the browser** in light, dark and at 375 px: edit from all three places, a private URL shows the error under the field, Ctrl+K opens an endpoint, pausing changes badge and counts. Commit `feat: add a command palette and the monitoring card menu`.

---

### Task 4: Mail, password reset, verification and account

**Files:**
- Create: `server/utils/{mailer,mailContent,authTokens,accountRateLimit,emailFilter}.ts`, `server/api/auth/{forgot-password,reset-password,verify-email}.post.ts`, `server/api/account/index.patch.ts`, `server/api/account/password.post.ts`, `server/api/account/verification.post.ts`, `server/api/account/sessions/{index.get,index.delete,[id].delete}.ts`, `shared/schemas/account.ts`, `app/pages/(auth)/reset-password.vue`, `app/pages/verify-email.vue`, `app/pages/(app)/account/{index,security}.vue`, `app/components/account/{AccountForm,PasswordForm,SessionList}.vue`
- Modify: `server/workers/processors/mail.ts`, `server/api/auth/register.post.ts`, `server/utils/device.ts`, `shared/schemas/auth.ts`, `app/pages/(auth)/{forgot-password,login,register}.vue`, `app/layouts/auth.vue`, `app/composables/useAuth.ts`, `app/types/auth.ts`, `app/components/layout/UserMenu.vue`
- Test: `tests/{authTokens,mailContent,emailFilter,accountSchema}.test.mjs`

**Interfaces:**
- Consumes from Task 1: `addNotification('mail', { type, userId })`, `NotificationProcessor`, `enforceRateLimit`, `getClientIP`.
- Produces:

```ts
// server/utils/authTokens.ts
export function createAuthToken(): { token: string, tokenHash: string }   // 32 random bytes as hex, SHA-256
export function hashAuthToken(token: string): string
export function getTokenExpiry(type: MailType, now: Date): Date
// server/utils/mailContent.ts
export function getMailConfig(env: Record<string, string | undefined>): { smtpUrl: string, from: string, appUrl: string } | null
export function getMailLink(type: MailType, appUrl: string, token: string): string
export function buildMail(type: MailType, input: { username: string, link: string }): { subject: string, text: string, html: string }
// server/utils/mailer.ts
export function isMailAvailable(): boolean
export async function sendMail(type: MailType, user: { email: string, username: string }, token: string): Promise<void>
// server/utils/emailFilter.ts
export function getEmailFilter(email: string): { equals: string, mode: 'insensitive' }
```

  `MailType = 'PASSWORD_RESET' | 'EMAIL_VERIFICATION'`. `shared/schemas/auth.ts` exports `usernameSchema`, `emailSchema` and `passwordSchema`.

- [ ] **Step 1: Write failing tests:**

```js
createAuthToken().token matches /^[0-9a-f]{64}$/; hashAuthToken(token) === tokenHash; two tokens differ
getTokenExpiry('PASSWORD_RESET', now) is now + 30 min; 'EMAIL_VERIFICATION' is now + 24 h
getMailConfig({ SMTP_URL, MAIL_FROM }) === null; with APP_URL 'https://m.example/' appUrl === 'https://m.example'
getMailLink('PASSWORD_RESET', 'https://m.example', 'abc') === 'https://m.example/reset-password#token=abc'; verification uses /verify-email
buildMail('PASSWORD_RESET', { username: '<b>x', link }): text includes link and '30 minutes'; html includes '&lt;b&gt;x' and not '<b>x'
// Review Focus 5: Prisma's insensitive equals is an ILIKE, so _ and % are wildcards
getEmailFilter(' A_b@Example.com ') deepEquals { equals: 'A\\_b@Example.com', mode: 'insensitive' }
accountUpdateSchema: {} fails; { email } without currentPassword fails with path ['currentPassword']; { username: 'new_name' } passes
passwordChangeSchema: different confirmation fails with path ['confirmPassword']; 7 characters fail
```

- [ ] **Step 2: Run, expect FAIL. Implement the pure files, expect PASS.** `emailFilter.ts` imports `./logQuerySchema.ts` for `escapeLike`.
- [ ] **Step 3: Mail processor.** Load the user, return if missing, inactive, or already verified (verification). Create the token, save its hash, send, and delete the token when sending fails so that a retry starts clean. Without mail config, development prints the link with `http://localhost:3000` as the base unless `APP_URL` is set, and other environments throw `UnrecoverableError`. SMTP errors are logged without address or link. Commit `feat: send account mails through the queue`.
- [ ] **Step 4: Password reset routes** (public).
  - `forgot-password`: IP limit 5/900 s, body, 503 `Password reset by email is not set up on this server` when `isMailAvailable()` is false, email limit 3/3600 s on the SHA-256 of the lowercase address, then up to 5 matching active users. Queue without awaiting, catch and log failures. Always `{ success: true }`.
  - `reset-password`: IP limit 10/900 s. Find the unexpired token, hash the password with `withPasswordLimit` and argon2id, then in one transaction `deleteMany` the token by hash, type and expiry. Count 1 is required, else 400 `This link is invalid or has expired`. Save the password, delete all sessions and all other reset tokens of the user.
- [ ] **Step 5: Verification.** Registration queues the mail after the user is created, without awaiting. `verify-email` (public, IP limit 20/900 s) consumes the token the same way and sets `emailVerifiedAt`. `account/verification` allows 3/3600 s per user, 409 when already verified, 503 `Email is not set up on this server` without mail, and 503 when the queue is unavailable.
- [ ] **Step 6: Account routes.** `accountRateLimit.ts` has the limits of this task, including `limitPasswordCheck(event, userId)`: `account:password:<userId>`, 5/300 s.
  - `PATCH /api/account`: a changed email needs the current password (403 `Current password is incorrect`), resets `emailVerifiedAt`, deletes all auth tokens and queues a verification mail. `P2002` gives 409 `Username or email is already in use`.
  - `POST /api/account/password`: needs the current password. In one transaction save the hash, delete the other sessions and all reset tokens.
  - Sessions: list unexpired ones with `id, deviceName, deviceType, browser, os, ipAddress, lastActiveAt, createdAt, isCurrent`, never the hash. Delete one (404 if not the user's, 400 for the current one). `DELETE /api/account/sessions` deletes all others.
  - `device.ts` uses `getClientIP(event)`, because `getRequestIP` gives the proxy's address in production.
- [ ] **Step 7: Commit** `feat: add password reset, email verification and account routes`.
- [ ] **Step 8: Pages.** Fix `forgot-password` (`:state`, field name `email`, loading, a neutral "If an account uses this address, a link is on its way." state, server message on 429 and 503). `reset-password` and `verify-email` read `location.hash` on mount, remove it with `history.replaceState`, and show a clear state for a missing or used link. `verify-email` works signed in or out, uses the auth layout, and refreshes the session when signed in. `register` gets `:loading`. The auth layout scrolls on short screens.
- [ ] **Step 9: Account pages.** Username, email with the password field shown only when the email changed, member since, verified state with a resend action. Security: password form, session list with the current one marked, sign out one, sign out all others with confirmation. Enable both `UserMenu` items and close the menu on click.
- [ ] **Step 10: Verify in the browser**: the development link from the console resets the password once and fails the second time, old sessions end, an unknown address gets the same answer, registration works with Redis stopped after the rate limit check. Commit `feat: add account, security and password reset pages`.

---

### Task 5: Settings UI

**Files:**
- Create: `app/components/settings/WebhookDeliveries.vue`
- Modify: `app/composables/useSettings.ts`, `app/components/settings/{GeneralSettings,WebhookSettings,DataSettings}.vue`, `app/pages/(app)/settings/index.vue`, `app/components/endpoints/AddEndpointModal.vue`
- Create: `app/utils/settingsForm.ts`; Test: `tests/settingsForm.test.mjs`

**Interfaces:**
- Consumes: `Settings`, `defaultSettings`, `retentionDays` (Task 1); `settingsSchema` and the settings, delivery and export routes (Task 2); `intervalOptions`, `timeoutOptions`, `withCurrentOption`, `createEndpointForm` (Task 3).
- Produces: `useSettings()` with `{ form, saved, status, error, refresh, errors, isDirty, isValid, saving, save, resetDefaults }`; `getChangedSettings(saved: Settings, form: Settings): Partial<Settings>`.

- [ ] **Step 1: Write a failing test:** equal values give `{}`; a changed threshold gives only that key; `webhookUrl` `''` and `null` count as equal; `' https://a.b '` is sent trimmed.
- [ ] **Step 2: Implement `getChangedSettings`, expect PASS.** `useSettings` fetches with the key `settings:<userId>`, copies into a reactive form, validates with `settingsSchema.safeParse`, and saves only changed keys. A refresh never overwrites unsaved edits. A server error with `data.field` shows at that field.
- [ ] **Step 3: Cards.** Each takes the form through `v-model` and `errors`. General uses the shared option lists, and Auto Monitoring reads "Start monitoring new endpoints automatically." Webhook: test button with loading and a success or error toast that shows the server text, usable with an unsaved URL; threshold only while slow is on; `WebhookDeliveries` with event, endpoint, time, status and error, an empty state, refreshed after a test and every 5 s. Data: retention from `retentionDays` with "Shorter retention also shortens the uptime history.", Export CSV as a download link, Clear Logs with a confirmation dialog that calls `DELETE /api/logs` and refreshes the log data.
- [ ] **Step 4: `AddEndpointModal`** starts from the saved defaults each time it opens. If settings cannot load, it uses `defaultSettings`.
- [ ] **Step 5: Verify in the browser** in light, dark and at 375 px: Save turns on and off, defaults do not save by themselves, a missing URL blocks Save with a field error, reload keeps values. Commit `feat: connect the settings page`.

---

### Task 6: Admin

**Files:**
- Create: `server/utils/admin.ts`, `server/utils/adminSchema.ts`, `server/api/admin/users/index.get.ts`, `server/api/admin/users/[id].patch.ts`, `app/middleware/admin.ts`, `app/pages/(app)/admin/users.vue`, `app/components/admin/EndpointLimitModal.vue`, `scripts/grant-admin.mjs`
- Modify: `app/components/layout/AppSidebar.vue`, `package.json` (one script)
- Test: `tests/adminSchema.test.mjs`

**Interfaces:**
- Consumes: `requireSession`; `useAuth().isAdmin`; the `/admin/users` title from Task 3.
- Produces: `requireAdmin(event): ReturnType<typeof requireSession>` (403 `Admin access required`). `GET /api/admin/users?page&pageSize&search` returns `{ items: { id, username, email, role, isActive, endpointLimit, endpointCount, lastLoginAt, createdAt }[], total, page, pageSize }`. `PATCH /api/admin/users/:id` takes `{ endpointLimit?, isActive? }`.

- [ ] **Step 1: Write failing tests:** `adminUserPatchSchema` accepts 0 and 1000, rejects -1, 1001, 1.5, `{}` and unknown keys such as `role`; `adminUsersQuerySchema` defaults to page 1, size 25, search `''`, and rejects size 201 and a search with `\0`.
- [ ] **Step 2: Implement the schemas, expect PASS.**
- [ ] **Step 3: Routes.** Search over username and email with `escapeLike`, order `createdAt desc, id desc`, explicit `select` without the password hash. Disabling oneself gives 400 `You cannot disable your own account`. Disabling deletes the user's sessions in the same transaction. Unknown id gives 404.
- [ ] **Step 4: Script.** `scripts/grant-admin.mjs` uses `dotenv/config` and `pg`: `UPDATE "User" SET role = 'ADMIN' WHERE username = $1`. No argument prints the usage and exits 1, an unknown user prints `User not found` and exits 1, success exits 0. Add `"admin:grant": "node scripts/grant-admin.mjs"`.
- [ ] **Step 5: UI.** Page middleware `['auth', 'admin']`; the `admin` middleware sends others to `/dashboard`. The sidebar item "Users" (`i-lucide-users`) shows only for admins. Table with search (300 ms debounce), `TablePagination` and a row menu: change limit, disable (with confirmation) or enable. The own row cannot be disabled.
- [ ] **Step 6: Verify** a normal user gets 403 from both routes and no menu item, and a disabled user is signed out on the next request. Commit `feat: add user administration`.

---

### Task 7: Quality, cleanup and README

**Files:**
- Create: `app/error.vue`, `app/components/shared/{EmptyState,LoadError}.vue`, `app/composables/useChartColors.ts`
- Modify: any file under `app/`, `README.md`, `package.json` and `pnpm-lock.yaml` (only to remove `@iconify-json/heroicons`), files with remaining type errors
- Delete: `server/utils/checkEndpoint.ts`, `app/composables/{useMonitoringEngine,useEndpointHistory,useEndpointUptime}.ts`, `app/pages/(app)/endpoints/[id].vue`, `app/components/endpoints/EndpointActions.vue`, `app/components/endpoints/details/*.vue`, `app/components/logs/*.vue`

- [ ] **Step 1: Delete dead code.** `app/layouts/default.vue` still calls `useMonitoringEngine()`: remove that call first. Check with a search that each file is unreferenced and each component is still 0 bytes. Commit `chore: remove unused code`.
- [ ] **Step 2: Type errors.** Fix the list from Task 1 until `pnpm typecheck` exits 0. No `any` and no `@ts-ignore`. Commit `fix: resolve remaining type errors`.
- [ ] **Step 3: Small screens.** `UDashboardSidebarToggle` in `AppHeader` below `lg`, wrapping header actions, horizontal scrolling inside tables, no page-wide overflow at 375 px on any route.
- [ ] **Step 4: States.** Dashboard, monitoring and endpoints: skeletons on the first load only, `EmptyState` with the add action when there are no endpoints, a different text when only the filter is empty, `LoadError` with Retry when the first load fails. A failed poll keeps the old data. `/monitoring/<unknown id>` shows "Endpoint not found". Charts and sparklines show "Not enough data yet" without a spinner. `error.vue` covers 404 and 500 with a link home.
- [ ] **Step 5: Truthful status strip.** `MonitoringStatus` shows "No endpoints", "All endpoints paused", "Checks are delayed" when an active endpoint is more than its interval plus 60 s overdue, and "Monitoring active" otherwise. Put the rule in `app/utils/monitoringState.ts` as `getMonitoringState(endpoints, now): 'empty' | 'paused' | 'delayed' | 'active'` and test all four results in `tests/monitoringState.test.mjs`. A never-checked endpoint counts from its `updatedAt`.
- [ ] **Step 6: Polling.** `usePolling` skips runs while `document.hidden` and runs once when the tab is visible again.
- [ ] **Step 7: Theme and accessibility.** Theme colours instead of fixed zinc in `EndpointUptimeHistory`, chart grids and scrollbars, and a "Downtime" entry in its legend. Labels for search inputs and selects, `aria-pressed` on filter buttons, `role="img"` with a text summary for charts, one `h1` per page (sidebar title and detail header are not `h1`). Fix `2xl: flex-row` in `EndpointStatusChart`, highlight the sidebar on nested routes, remove the heroicons package. Commit steps 3 to 7 as `feat: improve small screens, empty states and accessibility`.
- [ ] **Step 8: README.** Update badges (TypeScript 6), features, status table, tech stack, all environment variables, scripts, the monitoring diagram and text, routes, structure, models, limits and the finished roadmap. Add sections for running web and worker (the worker needs its own `PORT` and the same database, Redis and mail variables; the update steps apply to both), webhooks with the generic payload from the spec, mail, the first admin, and Redis `maxmemory-policy noeviction`. Remove the "run only one instance" and "one after another" notes. Commit `docs: describe the finished features`.
- [ ] **Step 9: Final check.** `pnpm test`, `pnpm typecheck`, `pnpm build`, then the built server once as `all` and once as `web` plus `worker`. Go through every route in light, dark and at 375 px with no console errors.
