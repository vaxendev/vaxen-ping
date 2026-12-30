import type { Ref } from 'vue'

export const useLogSeries = (range: Ref<number>, endpointId?: string) => {
    const { user } = useAuth()

    // The key leaves out the range, so the old points stay while a new range loads
    const key = computed(() => {
        const keys = getLogKeys(user.value?.id, endpointId)

        return endpointId ? keys.endpointSeries : keys.series
    })

    const { data, status, error, refresh } = useFetch('/api/logs/series', {
        key,
        query: {
            range,
            endpointId
        },
        cache: 'no-store',
        default: useKeptData(key)
    })

    return { data, status, error, refresh }
}
