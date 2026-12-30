import { prisma } from '../../../utils/prisma'
import { requireSession } from '../../../utils/session'

export default defineEventHandler(async (event) => {
    try {
        const session = await requireSession(event)

        setResponseHeader(event, 'Cache-Control', 'no-store')

        const sessions = await prisma.session.findMany({
            where: { userId: session.userId, expiresAt: { gt: new Date() } },
            orderBy: { lastActiveAt: 'desc' },
            select: {
                id: true,
                deviceName: true,
                deviceType: true,
                browser: true,
                os: true,
                ipAddress: true,
                lastActiveAt: true,
                createdAt: true
            }
        })

        return sessions.map(item => ({ ...item, isCurrent: item.id === session.id }))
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
