import type { Ref } from 'vue'

type FilterItem = {
    url: string
    name?: string
    status: string
    isPaused?: boolean
    responseTime?: number | null
}

export function useFilters<T extends FilterItem>(data: Ref<T[] | null | undefined>) {
    const search = ref('')
    const selectedStatus = ref('all')
    const selectedSort = ref('default')

    const statuses = [
        { label: 'All endpoints', value: 'all' },
        { label: 'Online', value: 'ONLINE' },
        { label: 'Offline', value: 'OFFLINE' },
        { label: 'Pending', value: 'PENDING' },
        { label: 'Paused', value: 'PAUSED' }
    ]

    const sortOptions = [
        { label: 'Sort by', value: 'default' },
        { label: 'Name (A-Z)', value: 'name' },
        { label: 'URL (A-Z)', value: 'url' },
        { label: 'Fastest first', value: 'fastest' },
        { label: 'Slowest first', value: 'slowest' }
    ]

    const filteredData = computed(() => {
        const query = search.value.trim().toLowerCase()

        const filtered = (data.value ?? []).filter(item => {
            const matchesSearch =
                item.url.toLowerCase().includes(query) ||
                (item.name ?? '').toLowerCase().includes(query)

            const matchesStatus =
                selectedStatus.value === 'all' ||
                getDisplayStatus(item) === selectedStatus.value

            return matchesSearch && matchesStatus
        })

        if (selectedSort.value === 'name') {
            return filtered.sort((a, b) =>
                (a.name ?? '').localeCompare(b.name ?? '')
            )
        }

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

    const clearFilters = () => {
        search.value = ''
        selectedStatus.value = 'all'
    }

    return {
        search,
        selectedStatus,
        selectedSort,
        statuses,
        sortOptions,
        clearFilters,
        filteredData
    }
}