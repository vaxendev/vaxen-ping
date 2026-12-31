import { setTimeout as sleep } from 'node:timers/promises'
import { getErrorName } from './errorName.ts'
import { SAVE_RETRY_MS } from './monitoringLimits.ts'
import { createThrottledLog } from './throttledLog.ts'

const logSaveError = createThrottledLog(undefined, message => console.error(message))

export async function saveUntilDone(
    save: () => Promise<unknown>,
    options: { retryMs?: number, log?: (message: string) => void } = {}
): Promise<void> {
    const { retryMs = SAVE_RETRY_MS, log } = options
    const logError = log ? createThrottledLog(undefined, log) : logSaveError

    while (true) {
        try {
            await save()
            return
        } catch (error: unknown) {
            logError(`[Database] Could not save a result, trying again (${getErrorName(error)})`)
            await sleep(retryMs)
        }
    }
}
