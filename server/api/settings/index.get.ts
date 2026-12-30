import { requireSession } from '../../utils/session'
import { getUserSettings } from '../../utils/userSettings'

export default defineEventHandler(async (event) => {
    try {
        const { userId } = await requireSession(event)

        return await getUserSettings(userId)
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
