import { addChecks, MONITORING_QUEUE } from '../queues/monitoringQueue'
import { addNotification } from '../queues/notificationsQueue'
import { runCleanup } from '../services/cleanup'
import { monitorEndpoint } from '../services/monitoring'
import { CHECK_CONCURRENCY, isDue } from '../utils/monitoringLimits'
import { prisma } from '../utils/prisma'
import { createThrottledLog } from '../utils/throttledLog'
import { startWorker } from './startWorker'

const getErrorName = (error: unknown) => error instanceof Error ? error.name : 'Unknown error'

const logScanError = createThrottledLog()

async function queueDueChecks(now: Date) {
    // The columns hold UTC without a time zone, so the parameter needs the same type
    const due = await prisma.$queryRaw<{ id: string }[]>`
        SELECT e."id"
        FROM "Endpoint" e
        JOIN "User" u ON u."id" = e."userId"
        WHERE NOT e."isPaused"
            AND u."isActive"
            AND (
                e."lastCheckAt" IS NULL
                OR e."lastCheckAt" + e."interval" * interval '1 second' <= ${now}::timestamp
            )
        ORDER BY e."lastCheckAt" ASC NULLS FIRST
        LIMIT 1000
    `

    await addChecks(due.map(endpoint => endpoint.id))
}

async function queuePendingDeliveries(now: Date) {
    const deliveries = await prisma.webhookDelivery.findMany({
        where: {
            status: 'PENDING',
            createdAt: { lt: new Date(now.getTime() - 60_000) }
        },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
        take: 100
    })

    await Promise.all(deliveries.map(({ id }) => addNotification('webhook', { deliveryId: id })))
}

async function runScan() {
    const now = new Date()

    try {
        await queueDueChecks(now)
        await queuePendingDeliveries(now)
    } catch (error: unknown) {
        logScanError(`[Monitoring] Scan failed: ${getErrorName(error)}`)
    }
}

async function runCheck(id: string) {
    try {
        const endpoint = await prisma.endpoint.findUnique({
            where: { id },
            select: {
                isPaused: true,
                lastCheckAt: true,
                interval: true,
                user: { select: { isActive: true } }
            }
        })

        if (
            !endpoint ||
            endpoint.isPaused ||
            !endpoint.user.isActive ||
            !isDue(endpoint, Date.now())
        ) return

        await monitorEndpoint(id)
    } catch (error: unknown) {
        if (isError(error) && [404, 409].includes(error.statusCode)) return

        console.error(`[Monitoring] Check failed: ${id} (${getErrorName(error)})`)
    }
}

export const startMonitoringWorker = () =>
    startWorker(MONITORING_QUEUE, CHECK_CONCURRENCY, async (job) => {
        if (job.name === 'scan') await runScan()
        else if (job.name === 'check') await runCheck(job.data.endpointId)
        else if (job.name === 'cleanup') await runCleanup(new Date())
    })
