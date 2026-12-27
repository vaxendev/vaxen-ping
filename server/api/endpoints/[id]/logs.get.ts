import { getCheckErrorMessage } from '../../../utils/checkErrorMessage'
import { endpointLogsQuerySchema } from '../../../utils/logQuerySchema'
import { prisma } from '../../../utils/prisma'
import { requireSession } from '../../../utils/session'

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

        const { page, pageSize, status } = await getValidatedQuery(event, endpointLogsQuerySchema.parse)

        const endpoint = await prisma.endpoint.findUnique({
            where: {
                id,
                userId: session.userId
            }
        })

        if (!endpoint) {
            throw createError({
                statusCode: 404,
                statusMessage: 'Endpoint not found'
            })
        }

        const where = {
            endpointId: id,
            endpoint: {
                userId: session.userId
            },
            ...(status !== 'all' && { status })
        }

        const [logs, total] = await Promise.all([
            prisma.checkLog.findMany({
                where,
                orderBy: [
                    { checkedAt: 'desc' },
                    { id: 'desc' }
                ],
                skip: (page - 1) * pageSize,
                take: pageSize,
                select: {
                    id: true,
                    status: true,
                    statusCode: true,
                    responseTime: true,
                    errorMessage: true,
                    checkedAt: true
                }
            }),
            prisma.checkLog.count({ where })
        ])

        const items = logs.map(log => ({
            ...log,
            errorMessage: getCheckErrorMessage(log.errorMessage)
        }))

        return { items, total, page, pageSize }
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
