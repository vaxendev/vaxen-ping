import { monitorEndpoint } from "../../../services/monitoring"

export default defineEventHandler(async (event) => {
    try {
        const id = getRouterParam(event, 'id')

        if (!id) {
            throw createError({
                statusCode: 400,
                statusMessage: 'Endpoint ID is required'
            })
        }

        return await monitorEndpoint(id) 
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