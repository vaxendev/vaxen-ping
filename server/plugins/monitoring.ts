import { getMonitoringRole } from '../utils/monitoringRole'
import { getOwnAddresses, parseAllowedOwnHosts, parseBlockedTargets } from '../utils/targetAddress'
import { startCleanupWorker } from '../workers/cleanupWorker'
import { startMailWorker } from '../workers/mailWorker'
import { startMonitoringWorker } from '../workers/monitoringWorker'
import type { RunningWorker } from '../workers/poller'
import { startWebhookWorker } from '../workers/webhookWorker'

export default defineNitroPlugin((nitroApp) => {
    const role = getMonitoringRole(process.env.MONITORING_ROLE)
    parseBlockedTargets(process.env.BLOCKED_TARGET_IPS)
    parseAllowedOwnHosts(process.env.ALLOWED_OWN_HOSTS)
    getOwnAddresses()
    const workers: RunningWorker[] = []

    if (role !== 'web') {
        workers.push(startMonitoringWorker(), startWebhookWorker(), startMailWorker(), startCleanupWorker())
    }

    if (role === 'worker') {
        // A middleware would run after the static files, and errors in the request hook are swallowed
        nitroApp.h3App.stack.unshift({
            route: '/',
            handler: defineEventHandler((event) => {
                if (event.path.split('?')[0] === '/api/health') return

                setResponseStatus(event, 404)

                return 'Not Found'
            })
        })
    }

    nitroApp.hooks.hook('close', async () => {
        await Promise.all(workers.map(worker => worker.close()))
    })
})
