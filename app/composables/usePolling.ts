export const usePolling = (
    callback: () => Promise<unknown>,
    interval = 5000
) => {
    let timer: ReturnType<typeof setInterval>
    let isRunning = false

    const run = async () => {
        if (isRunning || document.hidden) return

        isRunning = true

        try {
            await callback()
        } finally {
            isRunning = false
        }
    }

    const poll = () => {
        run().catch(console.error)
    }

    onMounted(() => {
        timer = setInterval(poll, interval)
        document.addEventListener('visibilitychange', poll)
    })

    onUnmounted(() => {
        clearInterval(timer)
        document.removeEventListener('visibilitychange', poll)
    })
}