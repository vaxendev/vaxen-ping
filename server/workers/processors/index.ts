import type { NotificationJobs, NotificationProcessor } from '../../queues/notificationsQueue'
import { processMail } from './mail'
import { processWebhook } from './webhook'

export const processors: { [N in keyof NotificationJobs]: NotificationProcessor<N> } = {
    webhook: processWebhook,
    mail: processMail
}
