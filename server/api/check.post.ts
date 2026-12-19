import { prisma } from '../utils/prisma'
import { requireSession } from '../utils/session'
import { monitorEndpoint } from '../services/monitoring'

export default defineEventHandler(async (event) => {
    const session = await requireSession(event)

    const endpoints = await prisma.endpoint.findMany({
        where: {
            userId: session.userId,
            isPaused: false
        },
        select: {
            id: true
        }
    })

    const results = []

    for (const endpoint of endpoints) {
        try {
            const result = await monitorEndpoint(
                endpoint.id,
                session.userId
            )

            results.push(result)
        } catch (error: unknown) {
            if (isError(error) && error.statusCode === 409) {
                continue
            }

            throw error
        }
    }

    return results
})