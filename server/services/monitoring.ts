import type { Endpoint, Prisma, WebhookEvent } from '../generated/prisma/client'
import type { CheckClaim } from '../queues/checkQueue'
import { prisma } from '../utils/prisma'
import { checkEndpointV2 } from '../utils/checkEndpointV2'
import { getCheckErrorMessage } from '../utils/checkErrorMessage'
import { getStatusEvents } from '../utils/statusEvents'
import { getUserSettings } from '../utils/userSettings'
import { getNewDeliveries } from '../utils/webhookDelivery'
import type { WebhookPayload } from '../utils/webhookMessage'
import { claimAndRun, runWithLease, saveCheck } from './checkLease'

type CheckResult = Awaited<ReturnType<typeof checkEndpointV2>>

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

async function runCheck(claim: CheckClaim, userId?: string): Promise<CheckResult> {
    // The endpoint may have changed, or another check may have finished, before the lease was taken
    const endpoint = await getEndpoint(claim.id, userId)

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
        timeout: claim.timeout,
        expectedStatus: endpoint.expectedStatus
    })

    const isSaved = await prisma.$transaction(async (tx) => {
        const settings = await getUserSettings(endpoint.userId, tx)
        const { events, isSlow } = getStatusEvents({
            previousStatus: endpoint.status,
            status: result.status,
            wasSlow: endpoint.isSlow,
            responseTime: result.responseTime,
            settings
        })

        if (!await saveCheck(tx, claim, endpoint, {
            status: result.status,
            isSlow,
            checkedAt: result.checkedAt
        })) return false

        await tx.checkLog.create({
            data: {
                endpointId: endpoint.id,
                ...result
            }
        })

        if (!events.length) return true

        const pendingCount = await tx.webhookDelivery.count({
            where: { userId: endpoint.userId, status: 'PENDING' }
        })

        await tx.webhookDelivery.createMany({
            data: getNewDeliveries(events, pendingCount).map(delivery => ({
                ...delivery,
                userId: endpoint.userId,
                endpointId: endpoint.id,
                payload: getPayload(delivery.event, endpoint, result, settings.slowThresholdMs) as unknown as Prisma.InputJsonObject
            }))
        })

        return true
    })

    if (!isSaved) {
        throw createError({
            statusCode: 409,
            statusMessage: 'Endpoint changed during the check. Please try again.'
        })
    }

    return {
        ...result,
        errorMessage: getCheckErrorMessage(result.errorMessage)
    }
}

export async function monitorEndpoint(id: string, userId: string): Promise<CheckResult> {
    await getEndpoint(id, userId)

    return claimAndRun(prisma, id, claim => runCheck(claim, userId))
}

export const runClaimedCheck = (claim: CheckClaim, userId?: string): Promise<CheckResult> =>
    runWithLease(prisma, claim, claim => runCheck(claim, userId))
