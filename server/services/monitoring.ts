import { prisma } from '../utils/prisma'
import { checkEndpointV2 } from '../utils/checkEndpointV2'
import { getCheckErrorMessage } from '../utils/checkErrorMessage'
import { getCheckGuard } from '../utils/checkGuard'
import { acquireCheckLock, releaseCheckLock } from '../utils/checkLock'
import { LOCK_GRACE_MS } from '../utils/monitoringLimits'

export async function monitorEndpoint(id: string, userId?: string) {
    const endpoint = await prisma.endpoint.findUnique({
        where: {
            id,
            ...(userId !== undefined ? { userId } : {})
        }
    })

    if (!endpoint) {
        throw createError({
            statusCode: 404,
            statusMessage: 'Endpoint not found'
        })
    }

    if (endpoint.isPaused) {
        throw createError({
            statusCode: 409,
            statusMessage: 'Endpoint is paused'
        })
    }

    const lock = await acquireCheckLock(id, endpoint.timeout + LOCK_GRACE_MS).catch(() => {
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
        const result = await checkEndpointV2({
            url: endpoint.url,
            method: endpoint.method,
            timeout: endpoint.timeout,
            expectedStatus: endpoint.expectedStatus
        })

        const isSaved = await prisma.$transaction(async (tx) => {
            const { count } = await tx.endpoint.updateMany({
                where: getCheckGuard(endpoint),
                data: {
                    status: result.status,
                    lastCheckAt: result.checkedAt,
                    ...(result.status !== endpoint.status ? { statusChangedAt: result.checkedAt } : {})
                }
            })

            if (count === 0) return false

            await tx.checkLog.create({
                data: {
                    endpointId: endpoint.id,
                    ...result
                }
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
    } finally {
        await releaseCheckLock(id, lock)
    }
}
