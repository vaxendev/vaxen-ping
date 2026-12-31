export const useLogSummary = () => {
    const { user } = useAuth()

    const key = computed(() => getLogKeys(user.value?.id).summary)

    const { data, status, error, refresh } = useSessionFetch('/api/logs/summary', {
        key,
        enabled: () => !!user.value,
        cache: 'no-store',
        default: useKeptData(key)
    })

    const averageResponseTime = computed(() => {
        return data.value?.totals.averageResponseTime ?? null
    })

    const byEndpoint = computed(() => {
        const result: Record<string, NonNullable<typeof data.value>['endpoints'][number]> = {}

        for (const item of data.value?.endpoints ?? []) {
            result[item.endpointId] = item
        }

        return result
    })

    return {
        data,
        status,
        error,
        refresh,
        averageResponseTime,
        byEndpoint
    }
}
