import { retentionDays } from '#shared/utils/settings'
import { getErrorName } from '../utils/errorName'
import { deleteExpiredLogs } from '../utils/logDeletion'
import { getRetentionCutoff } from '../utils/logRetention'
import { prisma } from '../utils/prisma'
import { deleteExpiredRateLimits } from '../utils/rateLimitStore'

const DELIVERY_RETENTION_DAYS = 30

export async function runCleanup(now: Date): Promise<void> {
    const steps: [string, () => Promise<{ count: number }>][] = [
        ...retentionDays.map((days): [string, () => Promise<{ count: number }>] =>
            [`logs older than ${days} days`, async () => ({ count: await deleteExpiredLogs(prisma, now, days) })]
        ),
        ['old deliveries', () => prisma.webhookDelivery.deleteMany({
            where: { createdAt: { lt: getRetentionCutoff(now, DELIVERY_RETENTION_DAYS) } }
        })],
        ['expired sessions', () => prisma.session.deleteMany({ where: { expiresAt: { lt: now } } })],
        ['expired tokens', () => prisma.authToken.deleteMany({ where: { expiresAt: { lt: now } } })],
        ['expired rate limits', async () => ({ count: await deleteExpiredRateLimits(prisma) })]
    ]

    for (const [name, run] of steps) {
        try {
            const { count } = await run()

            if (count > 0) {
                console.log(`[Cleanup] Deleted ${name}: ${count}`)
            }
        } catch (error: unknown) {
            console.error(`[Cleanup] Could not delete ${name} (${getErrorName(error)})`)
        }
    }
}
