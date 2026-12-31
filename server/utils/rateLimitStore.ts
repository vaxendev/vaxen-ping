import { createHash } from 'node:crypto'
import type { SqlDb } from './sqlDb.ts'

export async function hitRateLimit(
    db: SqlDb,
    key: string,
    windowSeconds: number
): Promise<{ count: number, retryAfter: number }> {
    const hash = createHash('sha256').update(key).digest('hex')

    const [hit] = await db.$queryRaw<{ count: number, retryAfter: number }[]>`
        INSERT INTO "RateLimit" AS r ("key", "count", "expiresAt")
        VALUES (${hash}::text, 1, now() AT TIME ZONE 'UTC' + ${windowSeconds}::int * interval '1 second')
        ON CONFLICT ("key") DO UPDATE
        SET "count" = CASE WHEN r."expiresAt" <= now() AT TIME ZONE 'UTC' THEN 1 ELSE r."count" + 1 END,
            "expiresAt" = CASE WHEN r."expiresAt" <= now() AT TIME ZONE 'UTC' THEN excluded."expiresAt" ELSE r."expiresAt" END
        RETURNING "count",
            LEAST(ceil(extract(epoch FROM "expiresAt" - now() AT TIME ZONE 'UTC')), ${windowSeconds}::int)::int AS "retryAfter"
    `

    if (!hit) throw new Error('The hit was not counted')

    return hit
}

export function deleteExpiredRateLimits(db: SqlDb): Promise<number> {
    return db.$executeRaw`DELETE FROM "RateLimit" WHERE "expiresAt" <= now() AT TIME ZONE 'UTC'`
}
