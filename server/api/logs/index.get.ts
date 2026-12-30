import { getCheckErrorMessage } from '../../utils/checkErrorMessage'
import { escapeLike, logsQuerySchema } from '../../utils/logQuerySchema'
import { prisma } from '../../utils/prisma'
import { requireSession } from '../../utils/session'

export default defineEventHandler(async (event) => {
    try {
        const session = await requireSession(event)

        const { page, pageSize, status, range, search } = await getValidatedQuery(event, logsQuerySchema.parse)

        const matchesSearch = {
            contains: escapeLike(search),
            mode: 'insensitive' as const
        }

        const scope = {
            endpoint: {
                userId: session.userId,
                ...(search && {
                    OR: [
                        { name: matchesSearch },
                        { url: matchesSearch }
                    ]
                })
            },
            ...(range && {
                checkedAt: {
                    gte: new Date(Date.now() - range * 60_000)
                }
            })
        }

        const where = {
            ...scope,
            ...(status !== 'all' && { status })
        }

        const [logs, statusCounts] = await Promise.all([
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
                    checkedAt: true,
                    endpoint: {
                        select: {
                            name: true,
                            url: true
                        }
                    }
                }
            }),
            prisma.checkLog.groupBy({
                by: ['status'],
                where: scope,
                _count: true
            })
        ])

        const counts = { total: 0, online: 0, offline: 0 }

        for (const item of statusCounts) {
            counts.total += item._count

            if (item.status === 'ONLINE') counts.online = item._count
            if (item.status === 'OFFLINE') counts.offline = item._count
        }

        const totals = { all: counts.total, ONLINE: counts.online, OFFLINE: counts.offline }

        return {
            items: logs.map(({ endpoint, ...log }) => ({
                ...log,
                ...endpoint,
                errorMessage: getCheckErrorMessage(log.errorMessage)
            })),
            total: totals[status],
            page,
            pageSize,
            counts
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
