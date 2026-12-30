import { Worker, type Job } from 'bullmq'
import { createQueueConnection, logQueueError } from '../queues/connection'
import { abortable } from '../utils/abortable'

const CLOSE_TIMEOUT_MS = 10_000

export interface RunningWorker {
    close(): Promise<void>
}

export function startWorker(
    queueName: string,
    concurrency: number,
    run: (job: Job) => Promise<void>
): RunningWorker {
    const connection = createQueueConnection()
    const worker = new Worker(queueName, run, { connection, concurrency })

    worker.on('error', logQueueError)

    return {
        async close() {
            await abortable(worker.close(), AbortSignal.timeout(CLOSE_TIMEOUT_MS)).catch(() => {})
            connection.disconnect()
        }
    }
}
