import type { FetchResult } from '#app'

export const useLogList = () => {
    const { user } = useAuth()

    const search = ref('')
    const debouncedSearch = ref('')
    const selectedStatus = ref('all')
    const selectedRange = ref(1440)
    const page = ref(1)
    const pageSize = ref(25)

    const statuses = [
        { label: 'All statuses', value: 'all' },
        { label: 'Online', value: 'ONLINE' },
        { label: 'Offline', value: 'OFFLINE' }
    ]

    const ranges = [
        { label: 'Last 30 minutes', value: 30 },
        { label: 'Last hour', value: 60 },
        { label: 'Last 24 hours', value: 1440 },
        { label: 'Last 7 days', value: 10080 },
        { label: 'All time', value: 0 }
    ]

    let searchTimer: ReturnType<typeof setTimeout>

    watch(search, (value) => {
        clearTimeout(searchTimer)

        searchTimer = setTimeout(() => {
            debouncedSearch.value = value.trim()
        }, 300)
    })

    onUnmounted(() => {
        clearTimeout(searchTimer)
    })

    // Must stay above useFetch, so that a filter change sends one request with page 1
    watch([debouncedSearch, selectedStatus, selectedRange, pageSize], () => {
        page.value = 1
    })

    // useFetch falls back to default() on an error, so this keeps the rows and the page
    const lastResponse = shallowRef<FetchResult<'/api/logs', 'get'>>()

    const { data, status, error, refresh } = useSessionFetch('/api/logs', {
        key: computed(() => getLogKeys(user.value?.id).list),
        query: {
            page,
            pageSize,
            status: selectedStatus,
            range: selectedRange,
            search: debouncedSearch
        },
        enabled: () => !!user.value,
        cache: 'no-store',
        transform: (response) => {
            lastResponse.value = response

            return response
        },
        default: () => lastResponse.value
    })

    // Server-rendered data arrives without a transform call in the browser
    lastResponse.value ??= data.value

    const items = computed(() => data.value?.items ?? [])
    const total = computed(() => data.value?.total ?? 0)
    const counts = computed(() => data.value?.counts ?? { total: 0, online: 0, offline: 0 })

    return {
        data,
        status,
        error,
        items,
        total,
        counts,
        refresh,
        search,
        selectedStatus,
        selectedRange,
        statuses,
        ranges,
        page,
        pageSize
    }
}
