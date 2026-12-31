import { abortable } from '../utils/abortable'
import { getMonitoringRole } from '../utils/monitoringRole'
import { prisma } from '../utils/prisma'

const HEALTH_TIMEOUT_MS = 2000

export default defineEventHandler(async (event) => {
    const isHealthy = await abortable(prisma.$queryRaw`SELECT 1`, AbortSignal.timeout(HEALTH_TIMEOUT_MS))
        .then(() => true, () => false)

    setResponseHeader(event, 'Cache-Control', 'no-store')
    setResponseStatus(event, isHealthy ? 200 : 503)

    return {
        status: isHealthy ? 'ok' : 'error',
        role: getMonitoringRole(process.env.MONITORING_ROLE)
    }
})
