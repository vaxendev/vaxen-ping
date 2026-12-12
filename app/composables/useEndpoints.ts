export const useEndpoints = () => {
    const { data, status, error, refresh } = useFetch('/api/check', {
        key: 'endpoints',
        cache: 'no-store'
    })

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
        totalEndpoints,
        onlineEndpoints,
        offlineEndpoints,
        lastCheck
    }
}