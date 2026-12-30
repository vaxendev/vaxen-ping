import { Queue } from 'bullmq'
import { abortable } from '../utils/abortable'
import { CLEANUP_INTERVAL_MS, QUEUE_TIMEOUT_MS, SCAN_INTERVAL_MS } from '../utils/monitoringLimits'
import { createQueueConnection, logQueueError } from './connection'

export const MONITORING_QUEUE = 'api-monitor-checks'

const jobOptions = { removeOnComplete: true, removeOnFail: true }

let hasStarted = false
let current: { queue: Queue, connection: ReturnType<typeof createQueueConnection> } | null = null

function getQueue() {
    if (!current) {
        const connection = createQueueConnection()
        const queue = new Queue(MONITORING_QUEUE, { connection })

        queue.on('error', logQueueError)
        current = { queue, connection }
    }

    return current
}

// BullMQ waits without limit while Redis is down
const withTimeout = <T>(promise: Promise<T>) =>
    abortable(promise, AbortSignal.timeout(QUEUE_TIMEOUT_MS))

export async function addChecks(ids: string[]): Promise<void> {
    if (!ids.length) return

    // Jobs without a priority run first, so the scan overtakes a backlog of checks
    await withTimeout(getQueue().queue.addBulk(ids.map(id => ({
        name: 'check',
        data: { endpointId: id },
        opts: { ...jobOptions, jobId: `check-${id}`, priority: 1 }
    }))))
}

// Safe to repeat: an existing scheduler keeps the time of its next job
export async function refreshSchedulers(): Promise<void> {
    const { queue, connection } = getQueue()

    await withTimeout(queue.waitUntilReady())

    // Commands sent during an outage would pile up and all run after the reconnect
    if (connection.status !== 'ready') {
        throw new Error('Redis is not connected')
    }

    await withTimeout(queue.upsertJobScheduler(
        'scan',
        { every: SCAN_INTERVAL_MS },
        { name: 'scan', opts: jobOptions }
    ))
    await withTimeout(queue.upsertJobScheduler(
        'cleanup',
        { every: CLEANUP_INTERVAL_MS },
        { name: 'cleanup', opts: jobOptions }
    ))

    if (!hasStarted) {
        await withTimeout(queue.add('cleanup', {}, { ...jobOptions, jobId: 'cleanup-start' }))
        hasStarted = true
    }
}

export async function closeMonitoringQueue(): Promise<void> {
    if (!current) return

    const { queue, connection } = current

    current = null
    await queue.close()
    connection.disconnect()
}
