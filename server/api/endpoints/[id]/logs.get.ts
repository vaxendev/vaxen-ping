import { prisma } from '../../../utils/prisma'
import { requireSession } from '../../../utils/session'

export default defineEventHandler(async (event) => {
    const session = await requireSession(event)

    const id = getRouterParam(event, 'id')

    if (!id) {
        throw createError({
            statusCode: 400,
            statusMessage: 'Endpoint ID is required'
        })
    }

    const endpoint = await prisma.endpoint.findUnique({
        where: {
            id,
            userId: session.userId
        }
    })

    if (!endpoint) {
        throw createError({
            statusCode: 404,
            statusMessage: 'Endpoint not found'
        })
    }

    return await prisma.checkLog.findMany({
        where: {
            endpointId: id,
            endpoint: {
                userId: session.userId
            }
        },
        orderBy: {
            checkedAt: 'desc'
        }
    })
})