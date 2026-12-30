import { monitorEndpoint } from '../../../services/monitoring'
import { enforceRateLimit } from '../../../utils/authRateLimit'
import { SINGLE_CHECK_LIMIT } from '../../../utils/monitoringLimits'
import { requireSession } from '../../../utils/session'

export default defineEventHandler(async (event) => {
    try {
        const session = await requireSession(event)

        const id = getRouterParam(event, 'id')

        if (!id) {
            throw createError({
                statusCode: 400,
                statusMessage: 'Endpoint ID is required'
            })
        }

        await enforceRateLimit(
            event,
            `check:one:${session.userId}`,
            SINGLE_CHECK_LIMIT.limit,
            SINGLE_CHECK_LIMIT.windowSeconds
        )

        return await monitorEndpoint(id, session.userId)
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