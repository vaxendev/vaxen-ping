export const SCAN_INTERVAL_MS = 5000
export const CLEANUP_INTERVAL_MS = 3_600_000
export const SCHEDULER_REFRESH_MS = 60_000
export const SCHEDULER_RETRY_MS = 5000
export const CHECK_CONCURRENCY = 10
export const MANUAL_CHECK_CONCURRENCY = 5
export const NOTIFICATION_CONCURRENCY = 5
export const LOCK_GRACE_MS = 15_000
export const QUEUE_TIMEOUT_MS = 2000
export const SINGLE_CHECK_LIMIT = { limit: 30, windowSeconds: 60 }
export const CHECK_ALL_LIMIT = { limit: 6, windowSeconds: 60 }
export const MAX_BULK_IDS = 100

export function isDue(endpoint: { lastCheckAt: Date | null, interval: number }, now: number): boolean {
    return endpoint.lastCheckAt === null ||
        now - endpoint.lastCheckAt.getTime() >= endpoint.interval * 1000
}
