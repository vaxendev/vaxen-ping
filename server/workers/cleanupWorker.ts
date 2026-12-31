import { runCleanup } from '../services/cleanup'
import { abortable } from '../utils/abortable'
import { CLEANUP_INTERVAL_MS, CLOSE_TIMEOUT_MS } from '../utils/monitoringLimits'
import type { RunningWorker } from './poller'

export function startCleanupWorker(): RunningWorker {
    let running: Promise<void> | undefined

    const run = () => {
        running ??= runCleanup(new Date()).finally(() => {
            running = undefined
        })
    }

    run()

    const timer = setInterval(run, CLEANUP_INTERVAL_MS)

    return {
        async close() {
            clearInterval(timer)
            if (running) await abortable(running, AbortSignal.timeout(CLOSE_TIMEOUT_MS)).catch(() => {})
        }
    }
}
