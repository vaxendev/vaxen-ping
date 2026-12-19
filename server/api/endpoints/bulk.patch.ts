import { prisma } from "../../utils/prisma"
import { bulkUpdateEndpointSchema } from "../../utils/endpointSchema"
import { requireSession } from '../../utils/session'

export default defineEventHandler(async (event) => {
    try {
        const session = await requireSession(event)

        const body = await readValidatedBody(
            event,
            bulkUpdateEndpointSchema.parse
        )

        const updatedEndpoints = await prisma.endpoint.updateMany({
            where: {
                id: {
                    in: body.ids
                },
                userId: session.userId
            },
            data: {
                isPaused: body.isPaused
            }
        })

        return {
            success: true,
            count: updatedEndpoints.count
        }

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