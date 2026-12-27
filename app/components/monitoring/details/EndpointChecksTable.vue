
<template>
    <section class="flex flex-col rounded-xl border border-default bg-default">
        <div class="flex flex-wrap items-center justify-between gap-4 p-5">
            <div>
                <h2 class="font-semibold">
                    Recent Checks
                </h2>

                <p class="mt-1 text-sm text-muted">
                    Detailed history of endpoint checks.
                </p>
            </div>

           <select
                v-model="statusFilter"
                class="rounded-md border border-default bg-default px-3 py-2 text-sm outline-none"
            >
                <option value="all">All Status</option>
                <option value="ONLINE">Online</option>
                <option value="OFFLINE">Offline</option>
                <option value="PENDING">Pending</option>
            </select>
        </div>

        <div class="max-h-144 overflow-auto table-scroll">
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
                            <UBadge
                                :color="check.status === 'ONLINE' ? 'success' : check.status === 'OFFLINE' ? 'error' : 'warning'"
                                variant="soft"
                            >
                                <span
                                    class="size-1.5 rounded-full"
                                    :class="{
                                        'bg-green-500': check.status === 'ONLINE',
                                        'bg-red-500': check.status === 'OFFLINE',
                                        'bg-yellow-500': check.status === 'PENDING'
                                    }"
                                />

                                {{ check.status === 'ONLINE' ? 'Online' : check.status === 'OFFLINE' ? 'Offline' : 'Pending' }}
                            </UBadge>

                            <p
                                v-if="check.errorMessage"
                                class="mt-1 w-40 whitespace-normal text-xs text-muted sm:w-64"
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
                        <td colspan="4" class="py-12 text-center">
                            <div class="flex flex-col items-center gap-2">
                                <UIcon
                                    name="i-lucide-history"
                                    class="size-8 text-muted"
                                />

                                <p class="font-medium">
                                    No checks found
                                </p>

                                <p class="text-xs text-muted">
                                    There are no checks matching your filters.
                                </p>
                            </div>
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

const statusFilter = ref<'all' | 'ONLINE' | 'OFFLINE' | 'PENDING'>('all')
const page = ref(1)
const pageSize = ref(10)

// Must stay above useFetch, so that a filter change sends one request with page 1
watch([statusFilter, pageSize], () => {
    page.value = 1
})

// useFetch falls back to default() on an error, so this keeps the rows and the page
const lastResponse = shallowRef<FetchResult<'/api/endpoints/:id/logs', 'get'>>()

const { data, refresh } = useFetch(() => `/api/endpoints/${props.endpointId}/logs`, {
    key: computed(() => getLogKeys(user.value?.id, props.endpointId).endpointChecks),
    query: {
        page,
        pageSize,
        status: statusFilter
    },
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
    background: #52525b;
    border-radius: 10px;
}

.table-scroll::-webkit-scrollbar-thumb:hover {
    background: #71717a;
}

.table-scroll::-webkit-scrollbar-button {
    display: none;
}
</style>
