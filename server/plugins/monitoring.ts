import { closeMonitoringQueue, refreshSchedulers } from '../queues/monitoringQueue'
import { closeNotificationQueues } from '../queues/notificationsQueue'
import { SCHEDULER_REFRESH_MS, SCHEDULER_RETRY_MS } from '../utils/monitoringLimits'
import { getMonitoringRole } from '../utils/monitoringRole'
import { getOwnAddresses, parseBlockedTargets } from '../utils/targetAddress'
import { createThrottledLog } from '../utils/throttledLog'
import { startCleanupWorker } from '../workers/cleanupWorker'
import { startMailWorker } from '../workers/mailWorker'
import { startMonitoringWorker } from '../workers/monitoringWorker'
import type { RunningWorker } from '../workers/poller'
import { startWebhookWorker } from '../workers/webhookWorker'

const logSchedulerError = createThrottledLog()

export default defineNitroPlugin((nitroApp) => {
    const role = getMonitoringRole(process.env.MONITORING_ROLE)
    parseBlockedTargets(process.env.BLOCKED_TARGET_IPS)
    getOwnAddresses()
    const workers: RunningWorker[] = []
    let timer: NodeJS.Timeout | undefined
    let isClosing = false

    // Repeated so that monitoring recovers when Redis loses its data
    const schedule = async () => {
        let delay = SCHEDULER_REFRESH_MS

        try {
            await refreshSchedulers()
        } catch {
            delay = SCHEDULER_RETRY_MS
            if (!isClosing) logSchedulerError('[Monitoring] Could not refresh the schedulers')
        }

        if (!isClosing) timer = setTimeout(schedule, delay)
    }

    if (role !== 'web') {
        workers.push(startMonitoringWorker(), startWebhookWorker(), startMailWorker(), startCleanupWorker())
        void schedule()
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
        isClosing = true
        clearTimeout(timer)
        await Promise.all(workers.map(worker => worker.close()))
        await Promise.all([closeMonitoringQueue(), closeNotificationQueues()])
    })
})
