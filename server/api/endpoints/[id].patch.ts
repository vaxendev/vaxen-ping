import { prisma } from "../../utils/prisma"
import { assertCheckableUrl, updateEndpointSchema } from "../../utils/endpointSchema"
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
    
        const body = await readValidatedBody(
            event,
            updateEndpointSchema.parse
        )

        if (body.url !== undefined) {
            const stored = await prisma.endpoint.findUnique({
                where: {
                    id,
                    userId: session.userId
                },
                select: { url: true }
            })

            assertCheckableUrl(body.url, stored?.url)
        }
    
        const endpoint = await prisma.endpoint.update({
            where: {
                id,
                userId: session.userId
            },
            data: body
        })

        return endpoint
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