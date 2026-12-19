import { prisma } from "../../utils/prisma"
import { Prisma } from "../../generated/prisma/client"
import { requireSession } from '../../utils/session'

export default defineEventHandler(async (event) => {
    try {
        const session = await requireSession(event)

        const id = getRouterParam(event, 'id')
    
        if (!id) {
            throw createError({
                statusCode: 400,
                statusMessage: 'Endpoint ID is required'
            })
        }
    
        await prisma.endpoint.delete({
            where: {
                id,
                userId: session.userId
            }
        })
    
        return {
            success: true
        }
    } catch (error: unknown) {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
            if (error.code === 'P2025') {
                throw createError({
                    statusCode: 404,
                    statusMessage: 'Endpoint not found'
                })
            }
        }

        if (isError(error)) {
            throw error
        }

        throw createError({
            statusCode: 500,
            statusMessage: 'Internal Server Error'
        })
    }
})