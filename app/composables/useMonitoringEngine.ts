export const useMonitoringEngine = () => {
    const { data, status, refresh } = useEndpoints()
    const { addCheck } = useEndpointHistory()

    const checkInterval = 60000
    const nextCheckIn = useState('monitoring-next-check-in', () => 60)

    let nextCheckAt = 0
    let timer: ReturnType<typeof setInterval>

    const responseHistory = useState<{
        timestamp: number
        responseTime: number
    }[]>('dashboard-response-history', () => [])

    onMounted(() => {
        watch(data, (endpoints) => {
            if (!endpoints) return

            for (const endpoint of endpoints) {
                addCheck(endpoint.url, {
                    responseTime: endpoint.responseTime,
                    status: endpoint.status,
                    lastCheck: endpoint.lastCheck
                })
            }

            const times = endpoints
                .map(item => item.responseTime)
                .filter((time): time is number => time !== null)

            if (!times.length) return

            const timestamp = Math.max(...endpoints.map(item => item.lastCheck))

            if (responseHistory.value.some(item => item.timestamp === timestamp)) return

            const average = Math.round(
                times.reduce((sum, time) => sum + time, 0) / times.length
            )

            responseHistory.value.push({
                timestamp,
                responseTime: average
            })

            responseHistory.value = responseHistory.value.slice(-1440)
        }, { immediate: true })

        nextCheckAt = Date.now() + checkInterval

        timer = setInterval(() => {
            const now = Date.now()

            if (now >= nextCheckAt && status.value !== 'pending') {
                nextCheckAt = now + checkInterval
                refresh({ dedupe: 'defer' })
            }

            nextCheckIn.value = Math.max(
                0,
                Math.ceil((nextCheckAt - now) / 1000)
            )
        }, 1000)
    })

    onUnmounted(() => {
        clearInterval(timer)
    })
}