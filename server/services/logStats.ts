import { Prisma } from '../generated/prisma/client'
import { prisma } from '../utils/prisma'
import {
    HOUR_MS,
    foldDay,
    foldUptime24h,
    foldUptimeHistory,
    getSeriesBucketMs
} from '../utils/logAggregates'
import type {
    CheckStatus,
    DayRow,
    EndpointStats,
    HourRow,
    LatestCheck,
    LogSeries,
    LogSummary
} from '../utils/logAggregates'

type LatestRow = {
    endpointId: string
    status: CheckStatus | null
    statusCode: number | null
    responseTime: number | null
    checkedAt: Date | null
    responseTimes: number[]
}

type SeriesRow = {
    min: number | null
    avg: number | null
    max: number | null
    first: Date | null
    last: Date | null
}

export async function getLogSummary(userId: string, now: Date): Promise<LogSummary> {
    const from = new Date(now.getTime() - 24 * HOUR_MS)

    const [totals, recent, latest, dayRows] = await Promise.all([
        prisma.$queryRaw<LogSummary['totals'][]>`
            SELECT count(*)::int AS total,
                count(*) FILTER (WHERE l.status = 'ONLINE')::int AS online,
                count(*) FILTER (WHERE l.status = 'OFFLINE')::int AS offline,
                round(avg(l."responseTime"))::int AS "averageResponseTime"
            FROM "CheckLog" l JOIN "Endpoint" e ON e.id = l."endpointId"
            WHERE e."userId" = ${userId}`,

        prisma.checkLog.findMany({
            where: {
                endpoint: {
                    userId
                }
            },
            orderBy: [{ checkedAt: 'desc' }, { id: 'desc' }],
            take: 5,
            select: {
                id: true,
                status: true,
                statusCode: true,
                checkedAt: true,
                endpoint: {
                    select: {
                        name: true,
                        url: true
                    }
                }
            }
        }),

        prisma.$queryRaw<LatestRow[]>`
            SELECT e.id AS "endpointId", x.status, x."statusCode", x."responseTime", x."checkedAt",
                ARRAY(SELECT r."responseTime" FROM "CheckLog" r
                    WHERE r."endpointId" = e.id AND r."responseTime" IS NOT NULL
                    ORDER BY r."checkedAt" DESC, r.id DESC LIMIT 20) AS "responseTimes"
            FROM "Endpoint" e
            LEFT JOIN LATERAL (SELECT * FROM "CheckLog" c WHERE c."endpointId" = e.id
                ORDER BY c."checkedAt" DESC, c.id DESC LIMIT 1) x ON true
            WHERE e."userId" = ${userId}`,

        prisma.$queryRaw<(DayRow & { endpointId: string })[]>`
            SELECT l."endpointId",
                floor((round(extract(epoch FROM l."checkedAt") * 1000) - ${from.getTime()}::bigint) / 3600000)::int AS hour,
                count(*) FILTER (WHERE l.status = 'ONLINE')::int AS online,
                count(*) FILTER (WHERE l.status = 'OFFLINE')::int AS offline
            FROM "CheckLog" l JOIN "Endpoint" e ON e.id = l."endpointId"
            WHERE e."userId" = ${userId} AND l.status <> 'PENDING'
                AND l."checkedAt" >= ${from} AND l."checkedAt" <= ${now}
            GROUP BY 1, 2`
    ])

    return {
        totals: totals[0]!,
        recent: recent.map(({ endpoint, ...log }) => ({ ...log, ...endpoint })),
        endpoints: latest.map(({ endpointId, responseTimes, ...check }) => ({
            endpointId,
            latest: check.checkedAt ? check as LatestCheck : null,
            responseTimes: responseTimes.reverse(),
            uptime24h: foldDay(dayRows.filter(row => row.endpointId === endpointId))
        }))
    }
}

export async function getLogSeries(
    userId: string,
    rangeMinutes: number,
    now: Date,
    endpointId?: string
): Promise<LogSeries> {
    const rangeMs = rangeMinutes * 60_000
    const from = new Date(now.getTime() - rangeMs)
    const source = Prisma.sql`
        FROM "CheckLog" l JOIN "Endpoint" e ON e.id = l."endpointId"
        WHERE e."userId" = ${userId} AND l."responseTime" IS NOT NULL AND l."checkedAt" >= ${from}
            ${endpointId ? Prisma.sql`AND l."endpointId" = ${endpointId}` : Prisma.empty}`

    const [stats] = await prisma.$queryRaw<SeriesRow[]>`
        SELECT min(l."responseTime") AS min, round(avg(l."responseTime"))::int AS avg,
            max(l."responseTime") AS max, min(l."checkedAt") AS first, max(l."checkedAt") AS last
        ${source}`

    if (!stats?.first || !stats.last) {
        return { points: [], min: null, avg: null, max: null }
    }

    const width = getSeriesBucketMs(rangeMs, stats.last.getTime() - stats.first.getTime())

    const points = await prisma.$queryRaw<{ at: Date, responseTime: number }[]>`
        SELECT max(l."checkedAt") AS at, round(avg(l."responseTime"))::int AS "responseTime"
        ${source}
        GROUP BY floor(round(extract(epoch FROM l."checkedAt") * 1000) / ${width}::bigint)
        ORDER BY 1`

    return {
        points: points.map(({ at, responseTime }) => ({ timestamp: at.getTime(), responseTime })),
        min: stats.min,
        avg: stats.avg,
        max: stats.max
    }
}

// The caller checks that the endpoint belongs to the session user
export async function getEndpointStats(endpointId: string, now: Date): Promise<EndpointStats> {
    const latest = await prisma.checkLog.findFirst({
        where: {
            endpointId
        },
        orderBy: [{ checkedAt: 'desc' }, { id: 'desc' }],
        select: {
            status: true,
            statusCode: true,
            responseTime: true,
            checkedAt: true
        }
    })

    const end = new Date(Math.max(now.getTime(), latest?.checkedAt.getTime() ?? 0))
    const from = new Date(end.getTime() - 720 * HOUR_MS)

    const [average, hourRows] = await Promise.all([
        prisma.$queryRaw<{ averageResponseTime: number | null }[]>`
            SELECT round(avg("responseTime"))::int AS "averageResponseTime"
            FROM "CheckLog"
            WHERE "endpointId" = ${endpointId}`,

        prisma.$queryRaw<HourRow[]>`
            SELECT least(floor((round(extract(epoch FROM "checkedAt") * 1000) - ${from.getTime()}::bigint) / 3600000)::int, 719) AS hour,
                count(*) FILTER (WHERE status = 'ONLINE')::int AS online,
                count(*) FILTER (WHERE status = 'OFFLINE')::int AS offline,
                count(*) FILTER (WHERE status = 'PENDING')::int AS pending
            FROM "CheckLog"
            WHERE "endpointId" = ${endpointId}
                AND "checkedAt" >= ${from} AND "checkedAt" <= ${end}
            GROUP BY 1`
    ])

    return {
        latest,
        averageResponseTime: average[0]?.averageResponseTime ?? null,
        uptime24h: foldUptime24h(hourRows),
        uptimeHistory: foldUptimeHistory(hourRows, end.getTime())
    }
}
