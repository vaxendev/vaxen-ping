export const usePolling = (
    callback: () => Promise<unknown>,
    interval = 5000
) => {
    let timer: ReturnType<typeof setInterval>
    let isRunning = false

    const run = async () => {
        if (isRunning) return

        isRunning = true

        try {
            await callback()
        } finally {
            isRunning = false
        }
    }

    onMounted(() => {
        timer = setInterval(() => {
            run().catch(console.error)
        }, interval)
    })

    onUnmounted(() => {
        clearInterval(timer)
    })
}