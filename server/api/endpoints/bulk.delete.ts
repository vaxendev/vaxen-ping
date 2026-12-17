import { prisma } from "../../utils/prisma"
import { bulkDeleteEndpointSchema } from "../../utils/endpointSchema"

export default defineEventHandler(async (event) => {
    try {
        const body = await readValidatedBody(
            event,
            bulkDeleteEndpointSchema.parse
        )

        const deletedEndpoints = await prisma.endpoint.deleteMany({
            where: {
                id: {
                    in: body.ids
                }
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