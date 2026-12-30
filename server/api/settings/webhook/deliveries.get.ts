import { prisma } from '../../../utils/prisma'
import { requireSession } from '../../../utils/session'
import type { WebhookPayload } from '../../../utils/webhookMessage'

export default defineEventHandler(async (event) => {
    try {
        const { userId } = await requireSession(event)

        const deliveries = await prisma.webhookDelivery.findMany({
            where: { userId },
            orderBy: [
                { createdAt: 'desc' },
                { id: 'desc' }
            ],
            take: 10,
            select: {
                id: true,
                event: true,
                status: true,
                attempts: true,
                responseStatus: true,
                errorMessage: true,
                createdAt: true,
                deliveredAt: true,
                payload: true
            }
        })

        return deliveries.map(({ payload, ...delivery }) => ({
            ...delivery,
            endpointName: (payload as unknown as WebhookPayload).endpoint.name
        }))
    } catch (error: unknown) {
        if (isError(error)) {
            throw error
        }

        throw createError({
            statusCode: 500,
            statusMessage: 'Internal Server Error'
        })
    }
})
