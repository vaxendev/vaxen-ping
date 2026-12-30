import type { Endpoint, Prisma, WebhookEvent } from '../generated/prisma/client'
import { addWebhooks } from '../queues/notificationsQueue'
import { prisma } from '../utils/prisma'
import { checkEndpointV2 } from '../utils/checkEndpointV2'
import { getCheckErrorMessage } from '../utils/checkErrorMessage'
import { getCheckGuard } from '../utils/checkGuard'
import { acquireCheckLock, releaseCheckLock } from '../utils/checkLock'
import { LOCK_GRACE_MS } from '../utils/monitoringLimits'
import { getStatusEvents } from '../utils/statusEvents'
import { createThrottledLog } from '../utils/throttledLog'
import { getUserSettings } from '../utils/userSettings'
import { getNewDeliveries } from '../utils/webhookDelivery'
import type { WebhookPayload } from '../utils/webhookMessage'

type CheckResult = Awaited<ReturnType<typeof checkEndpointV2>>

const logQueueingError = createThrottledLog()

async function getEndpoint(id: string, userId?: string) {
    const endpoint = await prisma.endpoint.findUnique({
        where: {
            id,
            ...(userId !== undefined ? { userId } : {})
        },
        include: {
            user: { select: { isActive: true } }
        }
    })

    if (!endpoint) {
        throw createError({
            statusCode: 404,
            statusMessage: 'Endpoint not found'
        })
    }

    return endpoint
}

function getPayload(
    event: WebhookEvent,
    endpoint: Endpoint,
    result: CheckResult,
    slowThresholdMs: number
): WebhookPayload {
    const { id, name, url, method, status: previousStatus, statusChangedAt } = endpoint

    return {
        endpoint: { id, name, url, method },
        check: {
            status: result.status,
            previousStatus,
            statusCode: result.statusCode,
            responseTime: result.responseTime,
            error: getCheckErrorMessage(result.errorMessage),
            checkedAt: result.checkedAt.toISOString(),
            ...(event === 'ENDPOINT_RECOVERED' && statusChangedAt
                ? { downtimeMs: result.checkedAt.getTime() - statusChangedAt.getTime() }
                : {}),
            ...(event === 'ENDPOINT_SLOW' ? { thresholdMs: slowThresholdMs } : {})
        }
    }
}

async function queueDeliveries(ids: string[]) {
    try {
        await addWebhooks(ids)
    } catch {
        // The scan queues pending deliveries again
        logQueueingError('[Webhook] Could not queue a delivery')
    }
}

export async function monitorEndpoint(id: string, userId?: string) {
    const { timeout } = await getEndpoint(id, userId)

    const lock = await acquireCheckLock(id, timeout + LOCK_GRACE_MS).catch(() => {
        throw createError({
            statusCode: 503,
            statusMessage: 'Service temporarily unavailable'
        })
    })

    if (!lock) {
        throw createError({
            statusCode: 409,
            statusMessage: 'Endpoint is already being checked'
        })
    }

    try {
        // The endpoint may have changed, or another check may have finished, before the lock was taken
        const endpoint = await getEndpoint(id, userId)

        if (endpoint.isPaused) {
            throw createError({
                statusCode: 409,
                statusMessage: 'Endpoint is paused'
            })
        }

        if (!endpoint.user.isActive) {
            throw createError({
                statusCode: 409,
                statusMessage: 'Account is disabled'
            })
        }

        const result = await checkEndpointV2({
            url: endpoint.url,
            method: endpoint.method,
            timeout: endpoint.timeout,
            expectedStatus: endpoint.expectedStatus
        })

        const deliveryIds = await prisma.$transaction(async (tx) => {
            const settings = await getUserSettings(endpoint.userId, tx)
            const { events, isSlow } = getStatusEvents({
                previousStatus: endpoint.status,
                status: result.status,
                wasSlow: endpoint.isSlow,
                responseTime: result.responseTime,
                settings
            })

            const { count } = await tx.endpoint.updateMany({
                where: getCheckGuard(endpoint),
                data: {
                    status: result.status,
                    lastCheckAt: result.checkedAt,
                    isSlow,
                    ...(result.status !== endpoint.status ? { statusChangedAt: result.checkedAt } : {})
                }
            })

            if (count === 0) return null

            await tx.checkLog.create({
                data: {
                    endpointId: endpoint.id,
                    ...result
                }
            })

            if (!events.length) return []

            const pendingCount = await tx.webhookDelivery.count({
                where: { userId: endpoint.userId, status: 'PENDING' }
            })
            const deliveries = await tx.webhookDelivery.createManyAndReturn({
                data: getNewDeliveries(events, pendingCount).map(delivery => ({
                    ...delivery,
                    userId: endpoint.userId,
                    endpointId: endpoint.id,
                    payload: getPayload(delivery.event, endpoint, result, settings.slowThresholdMs) as unknown as Prisma.InputJsonObject
                })),
                select: { id: true, status: true }
            })

            return deliveries.filter(({ status }) => status === 'PENDING').map(({ id }) => id)
        })

        if (!deliveryIds) {
            throw createError({
                statusCode: 409,
                statusMessage: 'Endpoint changed during the check. Please try again.'
            })
        }

        await queueDeliveries(deliveryIds)

        return {
            ...result,
            errorMessage: getCheckErrorMessage(result.errorMessage)
        }
    } finally {
        await releaseCheckLock(id, lock)
    }
}
