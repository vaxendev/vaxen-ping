import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { enforceRateLimit } from '../../utils/authRateLimit'
import { getCheckErrorMessage } from '../../utils/checkErrorMessage'
import { toCsvRow } from '../../utils/csv'
import { EXPORT_LIMIT } from '../../utils/monitoringLimits'
import { prisma } from '../../utils/prisma'
import { requireSession } from '../../utils/session'

const BATCH_SIZE = 1000

// A Prisma cursor returns nothing once the cleanup has deleted its row
const readLogs = (userId: string, last?: { id: string, checkedAt: Date }) => prisma.checkLog.findMany({
    where: {
        endpoint: { userId },
        ...(last && {
            // The OR alone cannot use the index
            checkedAt: { lte: last.checkedAt },
            OR: [
                { checkedAt: { lt: last.checkedAt } },
                { checkedAt: last.checkedAt, id: { lt: last.id } }
            ]
        })
    },
    orderBy: [
        { checkedAt: 'desc' },
        { id: 'desc' }
    ],
    take: BATCH_SIZE,
    select: {
        id: true,
        checkedAt: true,
        status: true,
        statusCode: true,
        responseTime: true,
        errorMessage: true,
        endpoint: { select: { name: true, url: true } }
    }
})

async function* getCsv(userId: string, logs: Awaited<ReturnType<typeof readLogs>>) {
    yield `\uFEFF${toCsvRow(['checkedAt', 'name', 'url', 'status', 'statusCode', 'responseTime', 'errorMessage'])}`

    while (logs.length) {
        yield logs.map(log => toCsvRow([
            log.checkedAt.toISOString(),
            log.endpoint.name,
            log.endpoint.url,
            log.status,
            log.statusCode,
            log.responseTime,
            getCheckErrorMessage(log.errorMessage)
        ])).join('')

        if (logs.length < BATCH_SIZE) return

        logs = await readLogs(userId, logs.at(-1))
    }
}

export default defineEventHandler(async (event) => {
    try {
        const { userId } = await requireSession(event)

        await enforceRateLimit(event, `logs-export:${userId}`, EXPORT_LIMIT.limit, EXPORT_LIMIT.windowSeconds)

        // Read before the headers are sent, so that a database error still gives a 500
        const firstLogs = await readLogs(userId)

        setResponseHeaders(event, {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="api-monitor-logs-${new Date().toISOString().slice(0, 10)}.csv"`,
            'Cache-Control': 'no-store'
        })

        await pipeline(Readable.from(getCsv(userId, firstLogs)), event.node.res)
    } catch (error: unknown) {
        // The download was cut off, by the client or by a failed batch
        if (event.node.res.headersSent) return

        if (isError(error)) {
            throw error
        }

        throw createError({
            statusCode: 500,
            statusMessage: 'Internal Server Error'
        })
    }
})
