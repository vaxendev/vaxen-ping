import { prisma } from "../../utils/prisma"
import { requireSession } from '../../utils/session'

export default defineEventHandler(async (event) => {
    setResponseHeader(event, 'Cache-Control', 'no-store')
    
    const session = await requireSession(event)

    return await prisma.endpoint.findMany({
        where: {
            userId: session.userId
        },
        orderBy: {
            createdAt: "desc"
        }
    })
})