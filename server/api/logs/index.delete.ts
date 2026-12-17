import { prisma } from "../../utils/prisma"

export default defineEventHandler(async () => {
    try {
        const deletedLogs = await prisma.checkLog.deleteMany()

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