export const useEndpoints = () => {
    const { user } = useAuth()

    const key = computed(() => `endpoints:${user.value?.id ?? 'guest'}`)

    // Server time, because lastCheckAt comes from the server and the clock of the browser may be wrong
    const fetchedAt = useState('endpoints:fetched-at', () => Date.now())

    const { data, status, error, refresh } = useSessionFetch('/api/endpoints', {
        key,
        enabled: () => !!user.value,
        cache: 'no-store',
        default: useKeptData(key),
        onResponse: ({ response }) => {
            if (response.ok) fetchedAt.value = Date.parse(response.headers.get('date') ?? '') || Date.now()
        }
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
        return data.value?.filter(item => getDisplayStatus(item) === 'ONLINE').length ?? 0
    })

    const offlineEndpoints = computed(() => {
        return data.value?.filter(item => getDisplayStatus(item) === 'OFFLINE').length ?? 0
    })

    const pendingEndpoints = computed(() => {
        return data.value?.filter(item => getDisplayStatus(item) === 'PENDING').length ?? 0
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
        fetchedAt,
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