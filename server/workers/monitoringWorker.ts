import { claimDueChecks, type CheckClaim } from '../queues/checkQueue'
import { runClaimedCheck } from '../services/monitoring'
import { getErrorName } from '../utils/errorName'
import { CHECK_CONCURRENCY, CHECK_POLL_MS } from '../utils/monitoringLimits'
import { prisma } from '../utils/prisma'
import { startPoller } from './poller'

async function runCheck(claim: CheckClaim) {
    try {
        await runClaimedCheck(claim)
    } catch (error: unknown) {
        if (isError(error) && [404, 409].includes(error.statusCode)) return

        console.error(`[Monitoring] Check failed: ${claim.id} (${getErrorName(error)})`)
    }
}

export const startMonitoringWorker = () =>
    startPoller({
        name: 'Monitoring',
        concurrency: CHECK_CONCURRENCY,
        intervalMs: CHECK_POLL_MS,
        claim: (limit, runningIds) => claimDueChecks(prisma, limit, runningIds),
        run: runCheck
    })
