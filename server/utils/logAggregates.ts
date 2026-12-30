export type CheckStatus = 'ONLINE' | 'OFFLINE' | 'PENDING'
export type BlockState = 'online' | 'offline' | 'unknown'
export type LatestCheck = {
    status: CheckStatus
    statusCode: number | null
    responseTime: number | null
    checkedAt: Date
}
export type UptimeCount = { online: number, total: number }
export type UptimeBlock = { start: number, end: number, online: number, offline: number }
export type UptimeRange = UptimeCount & { hours: number, blocks: UptimeBlock[] }

export type LogSummary = {
    totals: { total: number, online: number, offline: number, averageResponseTime: number | null }
    recent: { id: string, name: string, url: string, status: CheckStatus, statusCode: number | null, checkedAt: Date }[]
    endpoints: {
        endpointId: string
        latest: LatestCheck | null
        responseTimes: number[]
        uptime24h: UptimeCount & { blocks: BlockState[] }
    }[]
}
export type LogSeries = {
    points: { timestamp: number, responseTime: number }[]
    min: number | null
    avg: number | null
    max: number | null
}
export type EndpointStats = {
    latest: LatestCheck | null
    averageResponseTime: number | null
    uptime24h: UptimeCount
    uptimeHistory: UptimeRange[]
}

export type DayRow = { hour: number, online: number, offline: number }
export type HourRow = DayRow & { pending: number }

export const HOUR_MS = 3_600_000
export const SERIES_BUCKETS = 120

const DAY_HOURS = 24
const HISTORY_HOURS = 720
const HISTORY_RANGES = [
    { hours: 24, blockHours: 1 },
    { hours: 168, blockHours: 2 },
    { hours: 720, blockHours: 12 }
]

export function foldDay(rows: DayRow[]): UptimeCount & { blocks: BlockState[] } {
    const blocks: BlockState[] = Array.from({ length: DAY_HOURS }, () => 'unknown')
    let online = 0
    let total = 0

    for (const row of rows) {
        online += row.online
        total += row.online + row.offline

        // A check exactly at `now` has hour 24: it counts, but has no block
        if (row.hour < DAY_HOURS) {
            blocks[row.hour] = row.offline > 0 ? 'offline' : 'online'
        }
    }

    return { online, total, blocks }
}

export function foldUptimeHistory(rows: HourRow[], end: number): UptimeRange[] {
    return HISTORY_RANGES.map(({ hours, blockHours }) => {
        const start = end - hours * HOUR_MS
        const blockMs = blockHours * HOUR_MS
        const blocks: UptimeBlock[] = Array.from({ length: hours / blockHours }, (_, index) => ({
            start: start + index * blockMs,
            end: start + (index + 1) * blockMs,
            online: 0,
            offline: 0
        }))
        let online = 0
        let total = 0

        for (const row of rows) {
            const block = blocks[Math.floor((row.hour - (HISTORY_HOURS - hours)) / blockHours)]

            // Older than this range
            if (!block) continue

            block.online += row.online
            block.offline += row.offline + row.pending
            online += row.online
            total += row.online + row.offline + row.pending
        }

        return { hours, online, total, blocks }
    })
}

export function foldUptime24h(rows: HourRow[]): UptimeCount {
    let online = 0
    let total = 0

    for (const row of rows) {
        if (row.hour < HISTORY_HOURS - DAY_HOURS) continue

        online += row.online
        total += row.online + row.offline
    }

    return { online, total }
}

// Narrows the buckets while the data still fits, so that a few recent checks
// do not collapse into one point on a long range
export function getSeriesBucketMs(rangeMs: number, spanMs: number): number {
    let width = rangeMs / SERIES_BUCKETS

    while (width > 1 && spanMs <= SERIES_BUCKETS * Math.floor(width / 2)) {
        width = Math.floor(width / 2)
    }

    return width
}
