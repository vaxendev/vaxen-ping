import { UnrecoverableError } from 'bullmq'
import type { NotificationProcessor } from '../../queues/notificationsQueue'

export const processMail: NotificationProcessor<'mail'> = async () => {
    throw new UnrecoverableError('Not implemented')
}
