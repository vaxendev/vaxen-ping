import { prisma } from "../../utils/prisma"
import { bulkDeleteEndpointSchema } from "../../utils/endpointSchema"
import { requireSession } from '../../utils/session'

export default defineEventHandler(async (event) => {
    try {
        const session = await requireSession(event)

        const body = await readValidatedBody(
            event,
            bulkDeleteEndpointSchema.parse
        )

        const deletedEndpoints = await prisma.endpoint.deleteMany({
            where: {
                id: {
                    in: body.ids
                },
                userId: session.userId
            }
        })

        return {
            success: true,
            count: deletedEndpoints.count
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