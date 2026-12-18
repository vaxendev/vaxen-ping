import { prisma } from "../utils/prisma"
import { monitorEndpoint } from "../services/monitoring"

export default defineNitroPlugin((nitroApp) => {
    console.log('Monitoring scheduler started')
    let isRunning = false

    const timer = setInterval(async () => {
        if (isRunning) return

        isRunning = true
        
        try {
            const endpoints = await prisma.endpoint.findMany({
                where: {
                    isPaused: false
                }
            })
            console.log('Active endpoints:', endpoints.length)

            for (const endpoint of endpoints) {
                const now = Date.now()
                const lastCheck = endpoint.lastCheckAt?.getTime() ?? 0
                const interval = endpoint.interval * 1000

                if (now - lastCheck >= interval) {
                    try {
                        await monitorEndpoint(endpoint.id)
                    } catch (error: unknown) {
                        console.error(
                            `Monitoring failed: ${endpoint.name}`,
                            error
                        );
                    }
                }
            }
        } catch (error: unknown) {
            console.error('Monitoring scheduler failed: ', error)
        } finally {
            isRunning = false
        }
    }, 5000)

    nitroApp.hooks.hook('close', () => {
        clearInterval(timer)
    })
})