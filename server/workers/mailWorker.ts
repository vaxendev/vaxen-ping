import { MAIL_QUEUE } from '../queues/notificationsQueue'
import { MAIL_CONCURRENCY } from '../utils/monitoringLimits'
import { processMail } from './processors/mail'
import { startWorker } from './startWorker'

export const startMailWorker = () =>
    startWorker(MAIL_QUEUE, MAIL_CONCURRENCY, async (job) => {
        // Webhook jobs from before the update can be dropped, the scan queues their deliveries again
        if (job.name === 'mail') await processMail(job.data)
    })
