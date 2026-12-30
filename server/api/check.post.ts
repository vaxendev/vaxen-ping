import { monitorEndpoint } from '../services/monitoring'
import { enforceRateLimit } from '../utils/authRateLimit'
import { mapWithConcurrency } from '../utils/mapWithConcurrency'
import { CHECK_ALL_LIMIT, MANUAL_CHECK_CONCURRENCY } from '../utils/monitoringLimits'
import { prisma } from '../utils/prisma'
import { requireSession } from '../utils/session'

export default defineEventHandler(async (event) => {
    try {
        const session = await requireSession(event)

        await enforceRateLimit(
            event,
            `check:all:${session.userId}`,
            CHECK_ALL_LIMIT.limit,
            CHECK_ALL_LIMIT.windowSeconds
        )

        const endpoints = await prisma.endpoint.findMany({
            where: {
                userId: session.userId,
                isPaused: false
            },
            select: {
                id: true
            }
        })

        const results = await mapWithConcurrency(endpoints, MANUAL_CHECK_CONCURRENCY, async ({ id }) => {
            try {
                return await monitorEndpoint(id, session.userId)
            } catch (error: unknown) {
                // 404 means that the endpoint was deleted while others were being checked
                if (isError(error) && [404, 409].includes(error.statusCode)) return null

                throw error
            }
        })

        return results.filter(result => result !== null)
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
