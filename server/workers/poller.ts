import { abortable } from '../utils/abortable.ts'
import { getErrorName } from '../utils/errorName.ts'
import { CLAIM_TIMEOUT_MS, CLOSE_TIMEOUT_MS, POLL_RETRY_MS } from '../utils/monitoringLimits.ts'
import { createThrottledLog } from '../utils/throttledLog.ts'

const MAX_ABANDONED_CLAIMS = 2

export interface RunningWorker {
    close(): Promise<void>
}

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

export function startPoller<T extends { id: string }>({
    name,
    concurrency,
    intervalMs,
    claim,
    run,
    retryMs = POLL_RETRY_MS,
    claimTimeoutMs = CLAIM_TIMEOUT_MS,
    closeTimeoutMs = CLOSE_TIMEOUT_MS,
    log = console.error
}: PollerOptions<T>): RunningWorker {
    const logClaimError = createThrottledLog(undefined, log)
    const running = new Map<string, Promise<void>>()
    let claiming: Promise<void> | undefined
    let timer: NodeJS.Timeout | undefined
    let abandonedClaims = 0
    let isClosing = false

    const runJob = async (job: T) => {
        try {
            await run(job)
        } catch (error: unknown) {
            log(`[${name}] Job failed (${getErrorName(error)})`)
        }
    }

    const start = (jobs: T[]) => {
        for (const job of jobs) {
            if (running.has(job.id)) continue

            running.set(job.id, runJob(job).finally(() => {
                running.delete(job.id)
                next()
            }))
        }
    }

    const claimJobs = async (): Promise<number> => {
        const limit = concurrency - running.size
        const claimed = (async () => claim(limit, [...running.keys()]))()

        try {
            const jobs = await abortable(claimed, AbortSignal.timeout(claimTimeoutMs))

            start(jobs)

            return jobs.length < limit ? intervalMs : 0
        } catch (error: unknown) {
            logClaimError(`[${name}] Could not claim jobs (${getErrorName(error)})`)

            abandonedClaims++
            claimed.then((jobs) => {
                if (!isClosing) start(jobs)
            }, () => {}).finally(() => {
                abandonedClaims--
                next()
            })

            return retryMs
        }
    }

    const next = () => {
        if (isClosing || claiming || timer) return
        if (running.size >= concurrency || abandonedClaims >= MAX_ABANDONED_CLAIMS) return

        claiming = claimJobs().then((delay) => {
            claiming = undefined
            if (isClosing) return
            if (!delay) return next()

            timer = setTimeout(() => {
                timer = undefined
                next()
            }, delay)
        })
    }

    const finish = async () => {
        await claiming
        await Promise.all(running.values())
    }

    next()

    return {
        async close() {
            isClosing = true
            clearTimeout(timer)
            await abortable(finish(), AbortSignal.timeout(closeTimeoutMs)).catch(() => {})
        }
    }
}
