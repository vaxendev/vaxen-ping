
<template>
    <section class="flex flex-col min-w-0 rounded-lg bg-default ring ring-default">
        <div class="flex flex-wrap items-center justify-between gap-4 p-5">
            <div>
                <h2 class="font-semibold">
                    Recent Checks
                </h2>

                <p class="mt-1 text-sm text-muted">
                    Detailed history of endpoint checks.
                </p>
            </div>

            <USelect
                v-model="statusFilter"
                :items="statuses"
                aria-label="Filter by status"
                class="w-40"
            />
        </div>

        <LoadError
            v-if="!data && error"
            text="Could not load the checks."
            :loading="requestStatus === 'pending'"
            class="px-5 pb-5"
            @retry="refresh()"
        />

        <div v-else class="max-h-144 overflow-auto table-scroll">
            <table class="w-full whitespace-nowrap text-left text-sm border-separate border-spacing-0">
                <thead class="sticky top-0 z-20 bg-default text-muted">
                    <tr>
                        <th class="px-5 py-3 font-medium border-b border-default">
                            Timestamp
                        </th>

                        <th class="px-5 py-3 font-medium border-b border-default">
                            Status
                        </th>

                        <th class="px-5 py-3 font-medium border-b border-default">
                            HTTP Code
                        </th>

                        <th class="px-5 py-3 font-medium border-b border-default">
                            Response Time
                        </th>
                    </tr>
                </thead>

                <tbody class="divide-y divide-default">
                    <tr
                        v-for="check in checks"
                        :key="check.id"
                        class="transition-colors hover:bg-elevated/50"
                    >
                        <td class="px-5 py-3 text-muted">
                            {{ formatDate(check.checkedAt) }}
                        </td>

                        <td class="px-5 py-3">
                            <EndpointStatusBadge :status="check.status" />

                            <p
                                v-if="check.errorMessage"
                                :title="check.errorMessage"
                                class="mt-1 line-clamp-3 w-36 whitespace-normal text-xs text-muted sm:w-64"
                            >
                                {{ check.errorMessage }}
                            </p>
                        </td>

                        <td class="px-5 py-3 font-mono">
                            {{ check.statusCode ?? '—' }}
                        </td>

                        <td class="px-5 py-3 tabular-nums">
                            {{ check.responseTime !== null
                                ? `${check.responseTime} ms`
                                : '—' }}
                        </td>
                    </tr>

                    <tr v-if="!checks.length">
                        <td colspan="4" class="py-12 text-center text-muted">
                            {{ emptyText }}
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>

        <AppPagination
            v-model:page="page"
            v-model:page-size="pageSize"
            :total="total"
            label="checks"
        />
    </section>
</template>

<script setup lang="ts">
import type { FetchResult } from '#app'
import AppPagination from '~/components/shared/TablePagination.vue'

const props = defineProps<{
    endpointId: string
}>()

const { user } = useAuth()

const statusFilter = ref('all')
const page = ref(1)
const pageSize = ref(25)

const statuses = [
    { label: 'All statuses', value: 'all' },
    { label: 'Online', value: 'ONLINE' },
    { label: 'Offline', value: 'OFFLINE' }
]

// Must stay above useFetch, so that a filter change sends one request with page 1
watch([statusFilter, pageSize], () => {
    page.value = 1
})

// useFetch falls back to default() on an error, so this keeps the rows and the page
const lastResponse = shallowRef<FetchResult<'/api/endpoints/:id/logs', 'get'>>()

const { data, status: requestStatus, error, refresh } = useSessionFetch(() => `/api/endpoints/${props.endpointId}/logs`, {
    key: computed(() => getLogKeys(user.value?.id, props.endpointId).endpointChecks),
    query: {
        page,
        pageSize,
        status: statusFilter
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

const checks = computed(() => data.value?.items ?? [])
const total = computed(() => data.value?.total ?? 0)

const emptyText = computed(() => {
    if (!data.value) return 'Loading checks...'

    return statusFilter.value === 'all' ? 'No checks yet' : 'No checks match your filter'
})

usePolling(async () => {
    await refresh()
}, 5000)

const formatDate = (checkedAt: string) =>
    new Date(checkedAt).toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
    })
</script>

<style scoped>
.table-scroll::-webkit-scrollbar {
    width: 6px;
    height: 6px;
}

.table-scroll::-webkit-scrollbar-track {
    background: transparent;
}

.table-scroll::-webkit-scrollbar-thumb {
    background: var(--ui-border-accented);
    border-radius: 10px;
}

.table-scroll::-webkit-scrollbar-thumb:hover {
    background: var(--ui-text-dimmed);
}

.table-scroll::-webkit-scrollbar-corner {
    background: transparent;
}

.table-scroll::-webkit-scrollbar-button {
    display: none;
}
</style>
