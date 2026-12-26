export const useLogSummary = () => {
    const { user } = useAuth()

    const { data, status, refresh } = useFetch('/api/logs/summary', {
        key: computed(() => getLogKeys(user.value?.id).summary),
        cache: 'no-store'
    })

    const averageResponseTime = computed(() => {
        return data.value?.totals.averageResponseTime ?? 0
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
        refresh,
        averageResponseTime,
        byEndpoint
    }
}
