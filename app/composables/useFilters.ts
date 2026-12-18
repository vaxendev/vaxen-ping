import type { Ref } from 'vue'

type FilterItem = {
    url: string
    name?: string
    status: string
    responseTime?: number | null
    checkedAt?: string
}

export function useFilters<T extends FilterItem>(
    data: Ref<T[] | null | undefined>,
    mode: 'endpoints' | 'logs' = 'endpoints'
) {
    const search = ref('')
    const selectedStatus = ref('all')
    const selectedSort = ref('default')
    const selectedRange = ref(mode === 'logs' ? 1440 : 0)

    const statuses = [
        {
            label: mode === 'logs' ? 'All statuses' : 'All endpoints',
            value: 'all'
        },
        { label: 'Online', value: 'ONLINE' },
        { label: 'Offline', value: 'OFFLINE' },
        ...(mode === 'endpoints'
            ? [{ label: 'Pending', value: 'PENDING' }]
            : [])
    ]

    const sortOptions = [
        { label: 'Sort by', value: 'default' },
        { label: 'URL (A-Z)', value: 'url' },
        { label: 'Fastest first', value: 'fastest' },
        { label: 'Slowest first', value: 'slowest' }
    ]

    const ranges = [
        { label: 'Last 30 minutes', value: 30 },
        { label: 'Last hour', value: 60 },
        { label: 'Last 24 hours', value: 1440 },
        { label: 'Last 7 days', value: 10080 },
        { label: 'All time', value: 0 }
    ]

    const filteredData = computed(() => {
        const query = search.value.trim().toLowerCase()
        const cutoff = Date.now() - selectedRange.value * 60_000

        const filtered = (data.value ?? []).filter(item => {
            const matchesSearch =
                item.url.toLowerCase().includes(query) ||
                (item.name ?? '').toLowerCase().includes(query)

            const matchesStatus =
                selectedStatus.value === 'all' ||
                item.status === selectedStatus.value

            const matchesRange =
                mode !== 'logs' ||
                selectedRange.value === 0 ||
                (
                    item.checkedAt !== undefined &&
                    new Date(item.checkedAt).getTime() >= cutoff
    )

            return matchesSearch && matchesStatus && matchesRange
        })

        if (selectedSort.value === 'url') {
            return filtered.sort((a, b) =>
                a.url.localeCompare(b.url)
            )
        }

        if (selectedSort.value === 'fastest') {
            return filtered.sort((a, b) =>
                (a.responseTime ?? Infinity) -
                (b.responseTime ?? Infinity)
            )
        }

        if (selectedSort.value === 'slowest') {
            return filtered.sort((a, b) =>
                (b.responseTime ?? -Infinity) -
                (a.responseTime ?? -Infinity)
            )
        }

        return filtered
    })

    return {
        search,
        selectedStatus,
        selectedSort,
        selectedRange,
        statuses,
        sortOptions,
        ranges,
        filteredData
    }
}