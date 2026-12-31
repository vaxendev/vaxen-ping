import { Worker, type Job, type WorkerOptions } from 'bullmq'
import { createQueueConnection, logQueueError } from '../queues/connection'
import { abortable } from '../utils/abortable'
import { CLOSE_TIMEOUT_MS } from '../utils/monitoringLimits'
import type { RunningWorker } from './poller'

export function startWorker(
    queueName: string,
    concurrency: number,
    run: (job: Job) => Promise<void>,
    settings?: WorkerOptions['settings']
): RunningWorker {
    const connection = createQueueConnection()
    const worker = new Worker(queueName, run, { connection, concurrency, settings })

    worker.on('error', logQueueError)

    return {
        async close() {
            await abortable(worker.close(), AbortSignal.timeout(CLOSE_TIMEOUT_MS)).catch(() => {})
            connection.disconnect()
        }
    }
}
