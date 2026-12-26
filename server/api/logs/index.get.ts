import { escapeLike, logsQuerySchema } from '../../utils/logQuerySchema'
import { prisma } from '../../utils/prisma'
import { requireSession } from '../../utils/session'

export default defineEventHandler(async (event) => {
    try {
        const session = await requireSession(event)

        const { page, pageSize, status, range, search } = await getValidatedQuery(event, logsQuerySchema.parse)

        const where = {
            endpoint: {
                userId: session.userId,
                ...(search && {
                    url: {
                        contains: escapeLike(search),
                        mode: 'insensitive' as const
                    }
                })
            },
            ...(status !== 'all' && { status }),
            ...(range && {
                checkedAt: {
                    gte: new Date(Date.now() - range * 60_000)
                }
            })
        }

        const [logs, total, statusCounts] = await Promise.all([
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
                    checkedAt: true,
                    endpoint: {
                        select: {
                            url: true
                        }
                    }
                }
            }),
            prisma.checkLog.count({ where }),
            prisma.checkLog.groupBy({
                by: ['status'],
                where: {
                    endpoint: {
                        userId: session.userId
                    }
                },
                _count: true
            })
        ])

        const counts = { total: 0, online: 0, offline: 0 }

        for (const item of statusCounts) {
            counts.total += item._count

            if (item.status === 'ONLINE') counts.online = item._count
            if (item.status === 'OFFLINE') counts.offline = item._count
        }

        return {
            items: logs.map(({ endpoint, ...log }) => ({ ...log, url: endpoint.url })),
            total,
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
