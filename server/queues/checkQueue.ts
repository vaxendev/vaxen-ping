import { randomUUID } from 'node:crypto'
import { LOCK_GRACE_MS } from '../utils/monitoringLimits.ts'
import type { SqlDb } from '../utils/sqlDb'

export interface CheckClaim {
    id: string
    token: string
    timeout: number
}

export function claimDueChecks(db: SqlDb, limit: number, runningIds: string[]): Promise<CheckClaim[]> {
    return db.$queryRaw<CheckClaim[]>`
        WITH due AS MATERIALIZED (
            SELECT e."id"
            FROM "Endpoint" e
            JOIN "User" u ON u."id" = e."userId"
            WHERE NOT e."isPaused"
                AND u."isActive"
                AND (
                    e."lastCheckAt" IS NULL
                    OR e."lastCheckAt" + e."interval" * interval '1 second' <= now() AT TIME ZONE 'UTC'
                )
                AND (e."checkLockedUntil" IS NULL OR e."checkLockedUntil" <= now() AT TIME ZONE 'UTC')
                AND e."id" <> ALL(${runningIds}::text[])
            ORDER BY GREATEST(e."lastCheckAt" + e."interval" * interval '1 second', e."checkLockedUntil") ASC NULLS FIRST
            LIMIT ${limit}::int
            FOR NO KEY UPDATE OF e SKIP LOCKED
        )
        UPDATE "Endpoint" e
        SET "checkLockToken" = ${randomUUID()}::text,
            "checkLockedUntil" = now() AT TIME ZONE 'UTC' + (e."timeout" + ${LOCK_GRACE_MS}::int) * interval '1 millisecond'
        FROM due
        WHERE e."id" = due."id"
        RETURNING e."id", e."checkLockToken" AS "token", e."timeout"
    `
}

export async function claimCheck(db: SqlDb, id: string): Promise<CheckClaim | null> {
    const [claim] = await db.$queryRaw<CheckClaim[]>`
        UPDATE "Endpoint"
        SET "checkLockToken" = ${randomUUID()}::text,
            "checkLockedUntil" = now() AT TIME ZONE 'UTC' + ("timeout" + ${LOCK_GRACE_MS}::int) * interval '1 millisecond'
        WHERE "id" = ${id}::text
            AND ("checkLockedUntil" IS NULL OR "checkLockedUntil" <= now() AT TIME ZONE 'UTC')
        RETURNING "id", "checkLockToken" AS "token", "timeout"
    `

    return claim ?? null
}

export async function releaseCheck(db: SqlDb, { id, token }: CheckClaim, holdMs = 0): Promise<void> {
    await db.$executeRaw`
        UPDATE "Endpoint"
        SET "checkLockToken" = NULL,
            "checkLockedUntil" = CASE WHEN ${holdMs}::int > 0
                THEN now() AT TIME ZONE 'UTC' + ${holdMs}::int * interval '1 millisecond' END
        WHERE "id" = ${id}::text AND "checkLockToken" = ${token}::text
    `
}
