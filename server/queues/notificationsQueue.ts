import { Queue, type JobsOptions } from 'bullmq'
import { abortable } from '../utils/abortable'
import { QUEUE_TIMEOUT_MS } from '../utils/monitoringLimits'
import { createQueueConnection, logQueueError } from './connection'

export const NOTIFICATIONS_QUEUE = 'api-monitor-notifications'

export interface NotificationJobs {
    webhook: { deliveryId: string }
    mail: { type: 'PASSWORD_RESET' | 'EMAIL_VERIFICATION', userId: string }
}

export type NotificationProcessor<N extends keyof NotificationJobs> = (
    data: NotificationJobs[N],
    attempt: { number: number, isLast: boolean }
) => Promise<void>

const attempts: Record<keyof NotificationJobs, number> = { webhook: 5, mail: 3 }

let current: { queue: Queue, connection: ReturnType<typeof createQueueConnection> } | null = null

function getQueue() {
    if (!current) {
        const connection = createQueueConnection()
        const queue = new Queue(NOTIFICATIONS_QUEUE, { connection })

        queue.on('error', logQueueError)
        current = { queue, connection }
    }

    return current.queue
}

export async function addNotification<N extends keyof NotificationJobs>(
    name: N,
    data: NotificationJobs[N]
): Promise<void> {
    const options: JobsOptions = {
        attempts: attempts[name],
        backoff: { type: 'exponential', delay: 10_000 },
        removeOnComplete: true,
        removeOnFail: true
    }

    if ('deliveryId' in data) options.jobId = data.deliveryId

    // BullMQ waits without limit while Redis is down
    await abortable(getQueue().add(name, data, options), AbortSignal.timeout(QUEUE_TIMEOUT_MS))
}

export async function closeNotificationsQueue(): Promise<void> {
    if (!current) return

    const { queue, connection } = current

    current = null
    await queue.close()
    connection.disconnect()
}
