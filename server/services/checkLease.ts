import { createError, isError } from 'h3'
import type { HttpMethod } from '../generated/prisma/client'
import { claimCheck, releaseCheck, type CheckClaim } from '../queues/checkQueue.ts'
import { CHECK_RETRY_MS } from '../utils/monitoringLimits.ts'
import type { SqlDb } from '../utils/sqlDb'

export interface CheckTarget {
    url: string
    method: HttpMethod
    expectedStatus: string
}

export interface CheckState {
    status: 'ONLINE' | 'OFFLINE'
    isSlow: boolean
    checkedAt: Date
}

export async function runWithLease<T>(
    db: SqlDb,
    claim: CheckClaim,
    run: (claim: CheckClaim) => Promise<T>
): Promise<T> {
    let holdMs = 0

    try {
        return await run(claim)
    } catch (error: unknown) {
        if (!isError(error)) holdMs = CHECK_RETRY_MS

        throw error
    } finally {
        await releaseCheck(db, claim, holdMs).catch(() => {})
    }
}

export async function claimAndRun<T>(
    db: SqlDb,
    id: string,
    run: (claim: CheckClaim) => Promise<T>
): Promise<T> {
    const claim = await claimCheck(db, id).catch(() => {
        throw createError({
            statusCode: 503,
            statusMessage: 'Service temporarily unavailable'
        })
    })

    if (!claim) {
        throw createError({
            statusCode: 409,
            statusMessage: 'Endpoint is already being checked'
        })
    }

    return runWithLease(db, claim, run)
}

export async function saveCheck(
    db: SqlDb,
    { id, token }: CheckClaim,
    { url, method, expectedStatus }: CheckTarget,
    { status, isSlow, checkedAt }: CheckState
): Promise<boolean> {
    const time = checkedAt.toISOString()
    const count = await db.$executeRaw`
        UPDATE "Endpoint"
        SET "status" = ${status}::text::"EndpointStatus",
            "isSlow" = ${isSlow}::boolean,
            "lastCheckAt" = ${time}::text::timestamptz AT TIME ZONE 'UTC',
            "statusChangedAt" = CASE WHEN "status" = ${status}::text::"EndpointStatus"
                THEN "statusChangedAt" ELSE ${time}::text::timestamptz AT TIME ZONE 'UTC' END,
            "updatedAt" = now() AT TIME ZONE 'UTC'
        WHERE "id" = ${id}::text
            AND "url" = ${url}::text
            AND "method" = ${method}::text::"HttpMethod"
            AND "expectedStatus" = ${expectedStatus}::text
            AND "checkLockToken" = ${token}::text
    `

    return count === 1
}
