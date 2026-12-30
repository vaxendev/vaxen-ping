import { prisma } from '../../../utils/prisma'
import { requireSession } from '../../../utils/session'

export default defineEventHandler(async (event) => {
    try {
        const session = await requireSession(event)

        const { count } = await prisma.session.deleteMany({
            where: { userId: session.userId, id: { not: session.id } }
        })

        return { success: true, count }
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
