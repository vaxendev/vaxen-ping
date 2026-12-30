import { closeMonitoringQueue, startSchedulers } from '../queues/monitoringQueue'
import { closeNotificationsQueue } from '../queues/notificationsQueue'
import { getMonitoringRole } from '../utils/monitoringRole'
import { startMonitoringWorker } from '../workers/monitoringWorker'
import { startNotificationsWorker } from '../workers/notificationsWorker'
import type { RunningWorker } from '../workers/startWorker'

const SCHEDULER_RETRY_MS = 5000

export default defineNitroPlugin((nitroApp) => {
    const role = getMonitoringRole(process.env.MONITORING_ROLE)
    const workers: RunningWorker[] = []
    let retryTimer: NodeJS.Timeout | undefined
    let isClosing = false

    const schedule = async () => {
        try {
            await startSchedulers()
        } catch {
            if (!isClosing) retryTimer = setTimeout(schedule, SCHEDULER_RETRY_MS)
        }
    }

    if (role !== 'web') {
        workers.push(startMonitoringWorker(), startNotificationsWorker())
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
        clearTimeout(retryTimer)
        await Promise.all(workers.map(worker => worker.close()))
        await Promise.all([closeMonitoringQueue(), closeNotificationsQueue()])
    })
})
