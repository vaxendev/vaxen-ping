import { claimDeliveries, saveDelivery } from '../queues/webhookQueue'
import { sendWebhook } from '../services/webhooks'
import { WEBHOOK_CONCURRENCY, WEBHOOK_POLL_MS } from '../utils/monitoringLimits'
import { prisma } from '../utils/prisma'
import { createDeliveryProcessor } from '../utils/webhookDelivery'
import { startPoller } from './poller'

export const startWebhookWorker = () =>
    startPoller({
        name: 'Webhook',
        concurrency: WEBHOOK_CONCURRENCY,
        intervalMs: WEBHOOK_POLL_MS,
        claim: (limit, runningIds) => claimDeliveries(prisma, limit, runningIds),
        run: createDeliveryProcessor({
            send: sendWebhook,
            save: (delivery, update) => saveDelivery(prisma, delivery, update)
        })
    })
