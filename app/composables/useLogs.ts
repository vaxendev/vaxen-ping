export const useLogs = () => {
    const { user } = useAuth()

    const { data, status, error, refresh } = useFetch('/api/logs', {
        key: computed(() => `logs:${user.value?.id ?? 'guest'}`),
        cache: 'no-store'
    })

    const totalChecks = computed(() => {
        return data.value?.length ?? 0
    })

    const successfulChecks = computed(() => {
        return data.value?.filter(item => item.status === 'ONLINE').length ?? 0
    })

    const failedChecks = computed(() => {
        return data.value?.filter(item => item.status === 'OFFLINE').length ?? 0
    })

    const successRate = computed(() => {
        if (!totalChecks.value) return 0

        return Number(((successfulChecks.value / totalChecks.value) * 100).toFixed(1))
    })

    const averageResponseTime = computed(() => {
        const logs = data.value?.filter(item => item.responseTime !== null) ?? []

        if (!logs.length) return 0

        const total = logs.reduce((sum, item) => {
            return sum + (item.responseTime ?? 0)
        }, 0)

        return Math.round(total / logs.length)
    })

    return {
        data,
        status,
        error,
        refresh,
        totalChecks,
        successfulChecks,
        failedChecks,
        successRate,
        averageResponseTime
    }
}