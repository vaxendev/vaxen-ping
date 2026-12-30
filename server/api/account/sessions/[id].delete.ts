import { z } from 'zod'
import { prisma } from '../../../utils/prisma'
import { requireSession } from '../../../utils/session'

export default defineEventHandler(async (event) => {
    try {
        const session = await requireSession(event)
        const { id } = await getValidatedRouterParams(event, z.object({ id: z.uuid() }).parse)

        if (id === session.id) {
            throw createError({
                statusCode: 400,
                statusMessage: 'Sign out to end the current session'
            })
        }

        const { count } = await prisma.session.deleteMany({
            where: { id, userId: session.userId }
        })

        if (!count) {
            throw createError({
                statusCode: 404,
                statusMessage: 'Session not found'
            })
        }

        return { success: true }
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
