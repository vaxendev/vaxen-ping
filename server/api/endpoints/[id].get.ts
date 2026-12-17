import { prisma } from "../../utils/prisma"

export default defineEventHandler(async (event) => {
    try {
        const id = getRouterParam(event, 'id')
    
        if (!id) {
            throw createError({
                statusCode: 400,
                statusMessage: "Endpoint ID is required"
            })
        }
    
        const endpoint = await prisma.endpoint.findUnique({
            where: {
                id
            }
        })
    
        if (!endpoint) {
            throw createError({
                statusCode: 404,
                statusMessage: "Endpoint not found"
            })
        }
    
        return endpoint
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