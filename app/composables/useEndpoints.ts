import type { FetchResult } from '#app'

export const useEndpoints = () => {
    const { user } = useAuth()
    const { payload } = useNuxtApp()

    const key = computed(() => `endpoints:${user.value?.id ?? 'guest'}`)

    const { data, status, error, refresh } = useFetch('/api/endpoints', {
        key,
        cache: 'no-store',
        // useFetch falls back to default() on an error, so this keeps the last loaded endpoints
        default: () => payload.data[key.value] as FetchResult<'/api/endpoints', 'get'> | undefined
    })

    const totalEndpoints = computed(() => {
        return data.value?.length ?? 0
    })

    const endpointLimit = computed(() => user.value?.endpointLimit ?? 0)

    const remainingEndpoints = computed(() =>
        Math.max(endpointLimit.value - totalEndpoints.value, 0)
    )

    const isLimitReached = computed(() =>
        isEndpointLimitReached(data.value, endpointLimit.value)
    )

    const canAdd = computed(() =>
        canAddEndpoint(data.value, endpointLimit.value)
    )

    const usagePercentage = computed(() => {
        if (!endpointLimit.value) return 0

        return Math.min(
            (totalEndpoints.value / endpointLimit.value) * 100,
            100
        )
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
        endpointLimit,
        remainingEndpoints,
        isLimitReached,
        canAdd,
        usagePercentage,
        onlineEndpoints,
        offlineEndpoints,
        pendingEndpoints,
        pausedEndpoints,
        lastCheck
    }
}