import { prisma } from '../utils/prisma'
import { checkEndpointV2 } from '../utils/checkEndpointV2'
import { getCheckErrorMessage } from '../utils/checkErrorMessage'

const activeChecks = new Set<string>()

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

    if (activeChecks.has(id)) {
        throw createError({
            statusCode: 409,
            statusMessage: 'Endpoint is already being checked'
        })
    }

    activeChecks.add(id)

    try {
        const result = await checkEndpointV2({
            url: endpoint.url,
            method: endpoint.method,
            timeout: endpoint.timeout,
            expectedStatus: endpoint.expectedStatus
        })

        await prisma.$transaction([
            prisma.endpoint.update({
                where: {
                    id,
                    userId: endpoint.userId
                },
                data: {
                    status: result.status,
                    lastCheckAt: result.checkedAt
                }
            }),

            prisma.checkLog.create({
                data: {
                    endpointId: endpoint.id,
                    ...result
                }
            })
        ])

        return {
            ...result,
            errorMessage: getCheckErrorMessage(result.errorMessage)
        }
    } finally {
        activeChecks.delete(id)
    }
}