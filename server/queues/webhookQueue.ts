import type { WebhookEvent } from '../generated/prisma/client'
import { WEBHOOK_ATTEMPTS, WEBHOOK_LEASE_MS } from '../utils/monitoringLimits.ts'
import type { SqlDb } from '../utils/sqlDb'
import { UNREACHABLE, type DeliveryUpdate } from '../utils/webhookDelivery.ts'
import type { WebhookPayload } from '../utils/webhookMessage'

export interface ClaimedDelivery {
    id: string
    attempts: number
    event: WebhookEvent
    payload: WebhookPayload
    webhookUrl: string
}

export function claimDeliveries(db: SqlDb, limit: number, runningIds: string[]): Promise<ClaimedDelivery[]> {
    return db.$queryRaw<ClaimedDelivery[]>`
        WITH due AS MATERIALIZED (
            SELECT d."id",
                s."webhookUrl",
                CASE
                    WHEN NOT u."isActive" OR s."webhookEnabled" IS NOT TRUE OR s."webhookUrl" IS NULL
                        THEN 'Webhook is turned off'
                    WHEN d."attempts" >= ${WEBHOOK_ATTEMPTS}::int THEN ${UNREACHABLE}::text
                END AS "failure"
            FROM "WebhookDelivery" d
            JOIN "User" u ON u."id" = d."userId"
            LEFT JOIN "UserSettings" s ON s."userId" = d."userId"
            WHERE d."status" = 'PENDING'
                AND (d."nextAttemptAt" IS NULL OR d."nextAttemptAt" <= now() AT TIME ZONE 'UTC')
                AND (d."lockedUntil" IS NULL OR d."lockedUntil" <= now() AT TIME ZONE 'UTC')
                AND d."id" <> ALL(${runningIds}::text[])
            ORDER BY COALESCE(d."nextAttemptAt", d."createdAt")
            LIMIT ${limit}::int
            FOR NO KEY UPDATE OF d SKIP LOCKED
        ), claimed AS (
            UPDATE "WebhookDelivery" d
            SET "status" = CASE WHEN due."failure" IS NULL THEN d."status" ELSE 'FAILED' END,
                "attempts" = d."attempts" + CASE WHEN due."failure" IS NULL THEN 1 ELSE 0 END,
                "responseStatus" = CASE WHEN due."failure" IS NULL THEN d."responseStatus" END,
                "errorMessage" = COALESCE(due."failure", d."errorMessage"),
                "lockedUntil" = CASE WHEN due."failure" IS NULL
                    THEN now() AT TIME ZONE 'UTC' + ${WEBHOOK_LEASE_MS}::int * interval '1 millisecond' END
            FROM due
            WHERE d."id" = due."id"
            RETURNING d."id", d."attempts", d."event", d."payload", due."webhookUrl", due."failure"
        )
        SELECT "id", "attempts", "event", "payload", "webhookUrl" FROM claimed WHERE "failure" IS NULL
    `
}

export async function saveDelivery(
    db: SqlDb,
    { id, attempts }: Pick<ClaimedDelivery, 'id' | 'attempts'>,
    { status, responseStatus, errorMessage, retryInMs }: DeliveryUpdate
): Promise<boolean> {
    const count = await db.$executeRaw`
        UPDATE "WebhookDelivery"
        SET "status" = ${status}::text::"DeliveryStatus",
            "responseStatus" = ${responseStatus}::int,
            "errorMessage" = ${errorMessage}::text,
            "deliveredAt" = CASE WHEN ${status}::text = 'DELIVERED' THEN now() AT TIME ZONE 'UTC' END,
            "nextAttemptAt" = now() AT TIME ZONE 'UTC' + ${retryInMs}::int * interval '1 millisecond',
            "lockedUntil" = NULL
        WHERE "id" = ${id}::text AND "attempts" = ${attempts}::int AND "status" = 'PENDING'
    `

    return count === 1
}
