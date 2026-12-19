import { prisma } from "../../utils/prisma"
import { requireSession } from '../../utils/session'

export default defineEventHandler(async (event) => {
    try {
        const session = await requireSession(event)

        const deletedLogs = await prisma.checkLog.deleteMany({
            where: {
                endpoint: {
                    userId: session.userId
                }
            }
        })

        return {
            success: true,
            count: deletedLogs.count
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