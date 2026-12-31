import { WEBHOOK_QUEUE } from '../queues/notificationsQueue'
import { WEBHOOK_CONCURRENCY } from '../utils/monitoringLimits'
import { getRetryDelay } from '../utils/webhookDelivery'
import { processWebhook } from './processors/webhook'
import { startWorker } from './startWorker'

export const startWebhookWorker = () =>
    startWorker(WEBHOOK_QUEUE, WEBHOOK_CONCURRENCY, async (job) => {
        await processWebhook(job.data, { isLast: job.attemptsMade + 1 >= (job.opts.attempts ?? 1) })
    }, {
        backoffStrategy: (attemptsMade, _type, error) => getRetryDelay(attemptsMade, error)
    })
