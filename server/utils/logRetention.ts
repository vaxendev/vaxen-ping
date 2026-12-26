export const LOG_RETENTION_DAYS = 30
export const LOG_CLEANUP_INTERVAL_MS = 3_600_000

export function getRetentionCutoff(now: Date): Date {
    return new Date(now.getTime() - LOG_RETENTION_DAYS * 86_400_000)
}

export function createCleanupRun(
    deleteOlderThan: (cutoff: Date) => Promise<number>
): () => Promise<void> {
    let isRunning = false

    return async () => {
        if (isRunning) return

        isRunning = true

        try {
            const count = await deleteOlderThan(getRetentionCutoff(new Date()))

            if (count > 0) {
                console.log('Deleted old logs:', count)
            }
        } catch (error: unknown) {
            console.error('Log cleanup failed:', error)
        } finally {
            isRunning = false
        }
    }
}
