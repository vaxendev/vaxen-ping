import type { FetchResult } from '#app'
import type { Ref } from 'vue'

export const useLogSeries = (range: Ref<number>, endpointId?: string) => {
    const { user } = useAuth()

    // The key leaves out the range, so the old points stay while a new range loads.
    // If that fails they have to go, because they would stand under the wrong range.
    const key = computed(() => {
        const keys = getLogKeys(user.value?.id, endpointId)

        return endpointId ? keys.endpointSeries : keys.series
    })

    const loadedRanges = useState<Record<string, number>>('log-series:ranges', () => ({}))
    const getKeptData = useKeptData(key)

    const { data, status, error, refresh } = useSessionFetch('/api/logs/series', {
        key,
        query: {
            range,
            endpointId
        },
        enabled: () => !!user.value,
        cache: 'no-store',
        transform: (response: FetchResult<'/api/logs/series', 'get'>) => {
            loadedRanges.value[key.value] = range.value

            return response
        },
        default: () => loadedRanges.value[key.value] === range.value ? getKeptData() : undefined
    })

    return { data, status, error, refresh }
}
