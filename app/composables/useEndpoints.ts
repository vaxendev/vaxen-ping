export const useEndpoints = () => {
    const { data, status, error, refresh } = useFetch('/api/check', {
        key: 'endpoints',
        cache: 'no-store'
    })

    const logs = useState<NonNullable<typeof data.value>>(
        'endpoint-logs',
        () => []
    )

    watch(data, (endpoints) => {
        if (!endpoints?.length) return

        const newLogs = endpoints.filter(endpoint =>
            !logs.value.some(log =>
                log.url === endpoint.url &&
                log.lastCheck === endpoint.lastCheck
            )
        )

        logs.value = [...newLogs, ...logs.value]
    }, { immediate: true })

    const totalEndpoints = computed(() => {
        return data.value?.length ?? 0
    })

    const onlineEndpoints = computed(() => {
        return data.value?.filter(item => item.status === 'online').length ?? 0
    })

    const offlineEndpoints = computed(() => {
        return data.value?.filter(item => item.status === 'offline').length ?? 0
    })

    const lastCheck = computed(() => {
        if (!data.value?.length) return null

        return Math.max(...data.value.map(item => item.lastCheck))
    })

    return {
        data,
        status,
        error,
        refresh,
        logs,
        totalEndpoints,
        onlineEndpoints,
        offlineEndpoints,
        lastCheck
    }
}