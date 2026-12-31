import { randomUUID } from 'node:crypto'
import type { MailType } from '../utils/authTokens.ts'
import { MAIL_ATTEMPTS, MAIL_LEASE_MS } from '../utils/monitoringLimits.ts'
import type { SqlDb } from '../utils/sqlDb.ts'

export interface ClaimedMail {
    id: string
    type: MailType
    userId: string
    attempts: number
}

export async function addMail(db: SqlDb, type: MailType, userId: string): Promise<void> {
    await db.$executeRaw`
        INSERT INTO "MailJob" ("id", "type", "userId", "createdAt")
        VALUES (${randomUUID()}::text, ${type}::text::"AuthTokenType", ${userId}::text, now() AT TIME ZONE 'UTC')
    `
}

export function claimMails(db: SqlDb, limit: number, runningIds: string[]): Promise<ClaimedMail[]> {
    return db.$queryRaw<ClaimedMail[]>`
        WITH due AS MATERIALIZED (
            SELECT "id", "attempts"
            FROM "MailJob"
            WHERE ("runAt" IS NULL OR "runAt" <= now() AT TIME ZONE 'UTC')
                AND ("lockedUntil" IS NULL OR "lockedUntil" <= now() AT TIME ZONE 'UTC')
                AND "id" <> ALL(${runningIds}::text[])
            ORDER BY COALESCE("runAt", "createdAt")
            LIMIT ${limit}::int
            FOR NO KEY UPDATE SKIP LOCKED
        ), ended AS (
            DELETE FROM "MailJob" m USING due
            WHERE m."id" = due."id" AND due."attempts" >= ${MAIL_ATTEMPTS}::int
        )
        UPDATE "MailJob" m
        SET "attempts" = m."attempts" + 1,
            "lockedUntil" = now() AT TIME ZONE 'UTC' + ${MAIL_LEASE_MS}::int * interval '1 millisecond'
        FROM due
        WHERE m."id" = due."id" AND due."attempts" < ${MAIL_ATTEMPTS}::int
        RETURNING m."id", m."type", m."userId", m."attempts"
    `
}

export async function finishMail(db: SqlDb, mail: ClaimedMail): Promise<boolean> {
    const count = await db.$executeRaw`
        DELETE FROM "MailJob"
        WHERE "id" = ${mail.id}::text AND "attempts" = ${mail.attempts}::int
    `

    return count === 1
}

export async function retryMail(db: SqlDb, mail: ClaimedMail, delayMs: number): Promise<boolean> {
    const count = await db.$executeRaw`
        UPDATE "MailJob"
        SET "runAt" = now() AT TIME ZONE 'UTC' + ${delayMs}::int * interval '1 millisecond', "lockedUntil" = NULL
        WHERE "id" = ${mail.id}::text AND "attempts" = ${mail.attempts}::int
    `

    return count === 1
}
