import type { Ref } from 'vue'

export const useLogSeries = (range: Ref<number>, endpointId?: string) => {
    const { user } = useAuth()

    // The key leaves out the range, so the old points stay while a new range loads
    const { data, status, refresh } = useFetch('/api/logs/series', {
        key: computed(() => {
            const keys = getLogKeys(user.value?.id, endpointId)

            return endpointId ? keys.endpointSeries : keys.series
        }),
        query: {
            range,
            endpointId
        },
        cache: 'no-store'
    })

    return { data, status, refresh }
}
