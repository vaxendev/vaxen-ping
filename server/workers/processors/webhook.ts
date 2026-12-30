import type { NotificationProcessor } from '../../queues/notificationsQueue'
import { sendWebhook } from '../../services/webhooks'
import { prisma } from '../../utils/prisma'
import { createDeliveryProcessor } from '../../utils/webhookDelivery'
import type { WebhookPayload } from '../../utils/webhookMessage'

const processDelivery = createDeliveryProcessor({
    send: sendWebhook,
    store: {
        async find(id) {
            const delivery = await prisma.webhookDelivery.findUnique({
                where: { id },
                select: {
                    status: true,
                    attempts: true,
                    event: true,
                    payload: true,
                    user: {
                        select: {
                            settings: { select: { webhookEnabled: true, webhookUrl: true } }
                        }
                    }
                }
            })

            if (!delivery) return null

            const { user: { settings }, payload, ...rest } = delivery

            return {
                ...rest,
                payload: payload as unknown as WebhookPayload,
                webhookUrl: settings?.webhookEnabled ? settings.webhookUrl : null
            }
        },
        async claim(id, attempts) {
            const { count } = await prisma.webhookDelivery.updateMany({
                where: { id, status: 'PENDING', attempts },
                data: { attempts: { increment: 1 } }
            })

            return count > 0
        },
        async save(id, update) {
            await prisma.webhookDelivery.updateMany({
                where: { id, status: 'PENDING' },
                data: update
            })
        }
    }
})

export const processWebhook: NotificationProcessor<'webhook'> = ({ deliveryId }, attempt) =>
    processDelivery(deliveryId, attempt)
