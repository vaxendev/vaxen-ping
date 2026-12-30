import { Queue } from 'bullmq'
import { abortable } from '../utils/abortable'
import { CLEANUP_INTERVAL_MS, QUEUE_TIMEOUT_MS, SCAN_INTERVAL_MS } from '../utils/monitoringLimits'
import { createQueueConnection, logQueueError } from './connection'

export const MONITORING_QUEUE = 'api-monitor-checks'

const jobOptions = { removeOnComplete: true, removeOnFail: true }

let current: { queue: Queue, connection: ReturnType<typeof createQueueConnection> } | null = null

function getQueue() {
    if (!current) {
        const connection = createQueueConnection()
        const queue = new Queue(MONITORING_QUEUE, { connection })

        queue.on('error', logQueueError)
        current = { queue, connection }
    }

    return current.queue
}

// BullMQ waits without limit while Redis is down
const withTimeout = <T>(promise: Promise<T>) =>
    abortable(promise, AbortSignal.timeout(QUEUE_TIMEOUT_MS))

export async function addChecks(ids: string[]): Promise<void> {
    if (!ids.length) return

    // Jobs without a priority run first, so the scan overtakes a backlog of checks
    await withTimeout(getQueue().addBulk(ids.map(id => ({
        name: 'check',
        data: { endpointId: id },
        opts: { ...jobOptions, jobId: `check-${id}`, priority: 1 }
    }))))
}

export async function startSchedulers(): Promise<void> {
    const queue = getQueue()

    // Without this, every retry during an outage would leave commands waiting for the connection
    await withTimeout(queue.waitUntilReady())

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
    await withTimeout(queue.add('cleanup', {}, { ...jobOptions, jobId: 'cleanup-start' }))
}

export async function closeMonitoringQueue(): Promise<void> {
    if (!current) return

    const { queue, connection } = current

    current = null
    await queue.close()
    connection.disconnect()
}
