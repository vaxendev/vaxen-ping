import { defaultSettings } from '../../shared/utils/settings.ts'
import { getRetentionCutoff } from './logRetention.ts'
import type { SqlDb } from './sqlDb.ts'

const BATCH_SIZE = 10_000

async function deleteLogsBefore(db: SqlDb, endpointId: string, before: Date, batchSize: number): Promise<number> {
    let total = 0
    let count: number

    do {
        count = await db.$executeRaw`
            WITH batch AS MATERIALIZED (
                SELECT "id"
                FROM "CheckLog"
                WHERE "endpointId" = ${endpointId}::text
                    AND "checkedAt" < ${before.toISOString()}::text::timestamptz AT TIME ZONE 'UTC'
                ORDER BY "checkedAt"
                LIMIT ${batchSize}::int
                FOR UPDATE SKIP LOCKED
            )
            DELETE FROM "CheckLog" l USING batch WHERE l."id" = batch."id"
        `
        total += count
    } while (count === batchSize)

    return total
}

export async function deleteUserLogs(db: SqlDb, userId: string, batchSize = BATCH_SIZE): Promise<number> {
    const endpoints = await db.$queryRaw<{ id: string, lastLogAt: Date | null }[]>`
        SELECT e."id",
            (SELECT max(l."checkedAt") FROM "CheckLog" l WHERE l."endpointId" = e."id") AS "lastLogAt"
        FROM "Endpoint" e
        WHERE e."userId" = ${userId}::text
    `
    let total = 0

    for (const { id, lastLogAt } of endpoints) {
        if (lastLogAt) total += await deleteLogsBefore(db, id, new Date(lastLogAt.getTime() + 1), batchSize)
    }

    return total
}

export async function deleteExpiredLogs(
    db: SqlDb,
    now: Date,
    days: number,
    batchSize = BATCH_SIZE
): Promise<number> {
    const endpoints = await db.$queryRaw<{ id: string }[]>`
        SELECT e."id"
        FROM "Endpoint" e
        LEFT JOIN "UserSettings" s ON s."userId" = e."userId"
        WHERE COALESCE(s."logRetentionDays", ${defaultSettings.logRetentionDays}::int) = ${days}::int
    `
    const cutoff = getRetentionCutoff(now, days)
    let total = 0

    for (const { id } of endpoints) total += await deleteLogsBefore(db, id, cutoff, batchSize)

    return total
}
