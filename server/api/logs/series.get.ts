import { getLogSeries } from '../../services/logStats'
import { seriesQuerySchema } from '../../utils/logQuerySchema'
import { prisma } from '../../utils/prisma'
import { requireSession } from '../../utils/session'

export default defineEventHandler(async (event) => {
    try {
        const session = await requireSession(event)

        const { range, endpointId } = await getValidatedQuery(event, seriesQuerySchema.parse)

        if (endpointId) {
            const endpoint = await prisma.endpoint.findUnique({
                where: {
                    id: endpointId,
                    userId: session.userId
                }
            })

            if (!endpoint) {
                throw createError({
                    statusCode: 404,
                    statusMessage: 'Endpoint not found'
                })
            }
        }

        return await getLogSeries(session.userId, range, new Date(), endpointId)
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
