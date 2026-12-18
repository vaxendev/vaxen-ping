import { prisma } from "../utils/prisma"
import { checkEndpointV2 } from "../utils/checkEndpointV2"

export async function monitorEndpoint(id: string) {
    const endpoint = await prisma.endpoint.findUnique({
        where: {
            id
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

    const result = await checkEndpointV2({
        url: endpoint.url,
        method: endpoint.method,
        timeout: endpoint.timeout
    })

    await prisma.$transaction([
        prisma.endpoint.update({
            where: {
                id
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

    return result
}
