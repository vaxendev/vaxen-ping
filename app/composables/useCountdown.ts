export const useCountdown = () => {
    const now = ref(Date.now())

    let timer: ReturnType<typeof setInterval>

    onMounted(() => {
        timer = setInterval(() => {
            now.value = Date.now()
        }, 1000)
    })

    onUnmounted(() => {
        clearInterval(timer)
    })

    const getNextCheckIn = (
        lastCheckAt: string | null,
        interval: number
    ) => {
        if (!lastCheckAt) return 0

        const lastCheck = new Date(lastCheckAt).getTime()
        const nextCheck = lastCheck + interval * 1000

        return Math.max(0, Math.ceil((nextCheck - now.value) / 1000))
    }

    return { now, getNextCheckIn }
}