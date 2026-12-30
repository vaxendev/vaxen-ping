import { abortable } from '../utils/abortable'
import { getMonitoringRole } from '../utils/monitoringRole'
import { prisma } from '../utils/prisma'
import { getRedis } from '../utils/redis'

const HEALTH_TIMEOUT_MS = 2000

const isReachable = (check: Promise<unknown>) =>
    abortable(check, AbortSignal.timeout(HEALTH_TIMEOUT_MS)).then(() => true, () => false)

export default defineEventHandler(async (event) => {
    const results = await Promise.all([
        isReachable(prisma.$queryRaw`SELECT 1`),
        isReachable(getRedis().then(redis => redis.ping()))
    ])
    const isHealthy = results.every(Boolean)

    setResponseHeader(event, 'Cache-Control', 'no-store')
    setResponseStatus(event, isHealthy ? 200 : 503)

    return {
        status: isHealthy ? 'ok' : 'error',
        role: getMonitoringRole(process.env.MONITORING_ROLE)
    }
})
