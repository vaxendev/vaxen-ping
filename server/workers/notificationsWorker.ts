import { MAIL_QUEUE, WEBHOOK_QUEUE } from '../queues/notificationsQueue'
import { MAIL_CONCURRENCY, WEBHOOK_CONCURRENCY } from '../utils/monitoringLimits'
import { getRetryDelay } from '../utils/webhookDelivery'
import { processMail } from './processors/mail'
import { processWebhook } from './processors/webhook'
import { startWorker } from './startWorker'

export const startWebhookWorker = () =>
    startWorker(WEBHOOK_QUEUE, WEBHOOK_CONCURRENCY, async (job) => {
        await processWebhook(job.data, { isLast: job.attemptsMade + 1 >= (job.opts.attempts ?? 1) })
    }, {
        backoffStrategy: (attemptsMade, _type, error) => getRetryDelay(attemptsMade, error)
    })

export const startMailWorker = () =>
    startWorker(MAIL_QUEUE, MAIL_CONCURRENCY, async (job) => {
        // Webhook jobs from before the update can be dropped, the scan queues their deliveries again
        if (job.name === 'mail') await processMail(job.data)
    })
