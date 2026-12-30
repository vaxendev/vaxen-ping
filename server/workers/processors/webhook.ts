import { UnrecoverableError } from 'bullmq'
import type { NotificationProcessor } from '../../queues/notificationsQueue'

export const processWebhook: NotificationProcessor<'webhook'> = async () => {
    throw new UnrecoverableError('Not implemented')
}
