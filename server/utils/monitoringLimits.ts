export const SCAN_INTERVAL_MS = 5000
export const CLEANUP_INTERVAL_MS = 3_600_000
export const SCHEDULER_REFRESH_MS = 60_000
export const SCHEDULER_RETRY_MS = 5000
export const CHECK_CONCURRENCY = 10
export const MANUAL_CHECK_CONCURRENCY = 5
export const MAIL_CONCURRENCY = 5
// More than MAX_PENDING_DELIVERIES, so that one dead receiver cannot take every slot
export const WEBHOOK_CONCURRENCY = 100
export const WEBHOOK_ATTEMPTS = 5
export const WEBHOOK_RETRY_DELAY_MS = 10_000
export const MAX_RETRY_AFTER_MS = 15 * 60_000
export const MAX_PENDING_DELIVERIES = 50
export const LOCK_GRACE_MS = 15_000
export const QUEUE_TIMEOUT_MS = 2000
export const CHECK_POLL_MS = 1000
export const WEBHOOK_POLL_MS = 1000
export const MAIL_POLL_MS = 2000
export const POLL_RETRY_MS = 5000
export const CLAIM_TIMEOUT_MS = 10_000
export const CLOSE_TIMEOUT_MS = 10_000
export const SAVE_RETRY_MS = 1000
export const CHECK_RETRY_MS = 5000
export const WEBHOOK_LEASE_MS = 60_000
export const MAIL_LEASE_MS = 120_000
export const MAIL_ATTEMPTS = 3
export const MAIL_RETRY_DELAY_MS = 10_000
export const RATE_LIMIT_TIMEOUT_MS = 2000
export const SINGLE_CHECK_LIMIT = { limit: 30, windowSeconds: 60 }
export const CHECK_ALL_LIMIT = { limit: 6, windowSeconds: 60 }
export const EXPORT_LIMIT = { limit: 5, windowSeconds: 300 }
export const MAX_BULK_IDS = 100

export function isDue(endpoint: { lastCheckAt: Date | null, interval: number }, now: number): boolean {
    return endpoint.lastCheckAt === null ||
        now - endpoint.lastCheckAt.getTime() >= endpoint.interval * 1000
}
