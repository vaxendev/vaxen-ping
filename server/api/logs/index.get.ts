import { prisma } from "../../utils/prisma"

export default defineEventHandler(async () => {
    try {
        const logs = await prisma.checkLog.findMany({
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