export const useEndpoints = () => {
    const { user } = useAuth()

    const { data, status, error, refresh } = useFetch('/api/endpoints', {
        key: computed(() => `endpoints:${user.value?.id ?? 'guest'}`),
        cache: 'no-store'
    })

    const totalEndpoints = computed(() => {
        return data.value?.length ?? 0
    })

    const onlineEndpoints = computed(() => {
        return data.value?.filter(item => item.status === 'ONLINE').length ?? 0
    })

    const offlineEndpoints = computed(() => {
        return data.value?.filter(item => item.status === 'OFFLINE').length ?? 0
    })

    const pendingEndpoints = computed(() => {
        return data.value?.filter(item => item.status === 'PENDING').length ?? 0
    })

    const pausedEndpoints = computed(() => {
        return data.value?.filter(item => item.isPaused).length ?? 0
    })

    const lastCheck = computed(() => {
        const timestamps = data.value
            ?.filter(item => item.lastCheckAt !== null)
            .map(item => new Date(item.lastCheckAt!).getTime()) ?? []
        
        if (!timestamps.length) return null

        return Math.max(...timestamps)
    })

    return {
        data,
        status,
        error,
        refresh,
        totalEndpoints,
        onlineEndpoints,
        offlineEndpoints,
        pendingEndpoints,
        pausedEndpoints,
        lastCheck
    }
}