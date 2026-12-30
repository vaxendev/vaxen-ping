import { createHash, randomBytes } from 'node:crypto'
import type { Prisma } from '../generated/prisma/client'
import type { NotificationJobs } from '../queues/notificationsQueue'

export type MailType = NotificationJobs['mail']['type']

const lifetimeMinutes: Record<MailType, number> = {
    PASSWORD_RESET: 30,
    EMAIL_VERIFICATION: 24 * 60
}

export function hashAuthToken(token: string): string {
    return createHash('sha256').update(token).digest('hex')
}

export function createAuthToken(): { token: string, tokenHash: string } {
    const token = randomBytes(32).toString('hex')

    return { token, tokenHash: hashAuthToken(token) }
}

export function getTokenExpiry(type: MailType, now: Date): Date {
    return new Date(now.getTime() + lifetimeMinutes[type] * 60_000)
}

// Every transaction that creates, uses or deletes tokens starts here. Otherwise a token for
// the old email address could be saved while that address is being replaced.
export async function lockUser(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`
}

export async function consumeAuthToken(
    tx: Prisma.TransactionClient,
    type: MailType,
    tokenHash: string
): Promise<boolean> {
    const { count } = await tx.authToken.deleteMany({
        where: { tokenHash, type, expiresAt: { gt: new Date() } }
    })

    return count === 1
}
