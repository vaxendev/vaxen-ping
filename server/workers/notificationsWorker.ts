import { NOTIFICATIONS_QUEUE, type NotificationJobs } from '../queues/notificationsQueue'
import { NOTIFICATION_CONCURRENCY } from '../utils/monitoringLimits'
import { processors } from './processors'
import { startWorker } from './startWorker'

const runProcessor = <N extends keyof NotificationJobs>(
    name: N,
    data: NotificationJobs[N],
    attempt: { number: number, isLast: boolean }
) => processors[name](data, attempt)

export const startNotificationsWorker = () =>
    startWorker(NOTIFICATIONS_QUEUE, NOTIFICATION_CONCURRENCY, async (job) => {
        const number = job.attemptsMade + 1

        await runProcessor(job.name as keyof NotificationJobs, job.data, {
            number,
            isLast: number >= (job.opts.attempts ?? 1)
        })
    })
