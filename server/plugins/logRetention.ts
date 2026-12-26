import { prisma } from '../utils/prisma'
import { createCleanupRun, LOG_CLEANUP_INTERVAL_MS } from '../utils/logRetention'

export default defineNitroPlugin((nitroApp) => {
    const run = createCleanupRun(async (cutoff) => {
        const { count } = await prisma.checkLog.deleteMany({
            where: { checkedAt: { lt: cutoff } }
        })

        return count
    })

    void run()
    const timer = setInterval(run, LOG_CLEANUP_INTERVAL_MS)

    nitroApp.hooks.hook('close', () => {
        clearInterval(timer)
    })
})
