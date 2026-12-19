import { prisma } from "../../utils/prisma"
import { requireSession } from '../../utils/session'

export default defineEventHandler(async (event) => {
    try {
        const session = await requireSession(event)

        const logs = await prisma.checkLog.findMany({
            where: {
                endpoint: {
                    userId: session.userId
                }
            },
            orderBy: {
                checkedAt: 'desc'
            },
            include: {
                endpoint: true
            }
        })

        return logs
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