import { prisma } from "../../utils/prisma"
import { omitCheckLease } from '../../utils/endpointFields'
import { requireSession } from '../../utils/session'

export default defineEventHandler(async (event) => {
    const session = await requireSession(event)

    const id = getRouterParam(event, 'id')

    if (!id) {
        throw createError({
            statusCode: 400,
            statusMessage: "Endpoint ID is required"
        })
    }

    const endpoint = await prisma.endpoint.findUnique({
        where: {
            id,
            userId: session.userId
        },
        omit: omitCheckLease
    })

    if (!endpoint) {
        throw createError({
            statusCode: 404,
            statusMessage: "Endpoint not found"
        })
    }

    return endpoint
})