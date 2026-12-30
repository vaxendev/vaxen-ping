import { Queue, type JobsOptions } from 'bullmq'
import { abortable } from '../utils/abortable'
import { QUEUE_TIMEOUT_MS, WEBHOOK_ATTEMPTS } from '../utils/monitoringLimits'
import { createQueueConnection, logQueueError } from './connection'

export const WEBHOOK_QUEUE = 'api-monitor-webhooks'
// Webhooks used to share this queue. Mail keeps the name, so that waiting mails survive an update.
export const MAIL_QUEUE = 'api-monitor-notifications'

export interface WebhookJob {
    deliveryId: string
}

export interface MailJob {
    type: 'PASSWORD_RESET' | 'EMAIL_VERIFICATION'
    userId: string
}

const MAIL_ATTEMPTS = 3

const jobOptions = { removeOnComplete: true, removeOnFail: true }

let current: {
    webhooks: Queue
    mail: Queue
    connection: ReturnType<typeof createQueueConnection>
} | null = null

function getQueues() {
    if (!current) {
        const connection = createQueueConnection()
        const webhooks = new Queue(WEBHOOK_QUEUE, { connection })
        const mail = new Queue(MAIL_QUEUE, { connection })

        webhooks.on('error', logQueueError)
        mail.on('error', logQueueError)
        current = { webhooks, mail, connection }
    }

    return current
}

// BullMQ waits without limit while Redis is down
const withTimeout = <T>(promise: Promise<T>) =>
    abortable(promise, AbortSignal.timeout(QUEUE_TIMEOUT_MS))

export async function addWebhooks(deliveryIds: string[]): Promise<void> {
    if (!deliveryIds.length) return

    await withTimeout(getQueues().webhooks.addBulk(deliveryIds.map(deliveryId => ({
        name: 'webhook',
        data: { deliveryId } satisfies WebhookJob,
        opts: {
            ...jobOptions,
            jobId: deliveryId,
            attempts: WEBHOOK_ATTEMPTS,
            // The worker computes the delay with getRetryDelay
            backoff: { type: 'webhook' }
        }
    }))))
}

export async function addMail(data: MailJob): Promise<void> {
    const options: JobsOptions = {
        ...jobOptions,
        attempts: MAIL_ATTEMPTS,
        backoff: { type: 'exponential', delay: 10_000 }
    }

    await withTimeout(getQueues().mail.add('mail', data, options))
}

export async function closeNotificationQueues(): Promise<void> {
    if (!current) return

    const { webhooks, mail, connection } = current

    current = null
    await Promise.all([webhooks.close(), mail.close()])
    connection.disconnect()
}
