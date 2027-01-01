<template>
    <LoadError
        v-if="loadError"
        text="Could not load your endpoints."
        :loading="loading"
        @retry="refreshAll"
    />

    <div v-else-if="!data || !summary" class="flex flex-col gap-6" aria-busy="true">
        <div class="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <USkeleton v-for="index in 4" :key="index" class="h-28" />
        </div>

        <USkeleton class="h-96" />
    </div>

    <FirstEndpoint
        v-else-if="!data.length"
        class="-mx-4"
        description="Enter a URL and choose how often to check it."
    />

    <div v-else class="flex w-full min-w-0 shrink-0 flex-col gap-6 lg:h-full lg:min-h-0 lg:shrink">
        <div class="grid shrink-0 grid-cols-2 lg:grid-cols-4 gap-4">
            <StatsCard
                title="Total Endpoints"
                :value="totalEndpoints"
                icon="i-lucide-globe"
            />

            <StatsCard
                title="Active Monitoring"
                :value="activeEndpoints"
                icon="i-lucide-activity"
                icon-color="text-green-500"
            />

            <StatsCard
                title="Paused"
                :value="pausedEndpoints"
                icon="i-lucide-circle-pause"
                icon-color="text-yellow-500"
            />

            <StatsCard
                title="Avg. Uptime (24h)"
                :value="averageUptime"
                icon="i-lucide-chart-no-axes-combined"
            />
        </div>

        <UCard
            class="flex min-h-0 min-w-0 flex-1 flex-col"
            :ui="{
                body: 'flex min-h-0 flex-1 flex-col overflow-hidden',
                footer: 'shrink-0 p-0 sm:p-0'
            }"
        >
            <div class="shrink-0">
                <CardHeader
                    title="All Endpoints"
                    icon="i-lucide-layers"
                    description="All your monitored endpoints in one place."
                >
                    <template #actions>
                        <div class="flex w-full items-center flex-wrap gap-3 sm:w-auto">
                            <UInput
                                v-model="search"
                                icon="i-lucide-search"
                                placeholder="Search endpoints..."
                                aria-label="Search endpoints"
                                class="w-full sm:w-64"
                                size="lg"
                            />

                            <USelect
                                v-model="selectedStatus"
                                :items="statuses"
                                aria-label="Filter by status"
                                :content="{ bodyLock: false }"
                                class="w-40 cursor-pointer"
                                size="lg"
                            />
                        </div>
                    </template>
                </CardHeader>
            </div>

            <div class="flex min-h-0 min-w-0 flex-1 flex-col">
                <DataTable
                    :data="paginatedEndpoints"
                    selectable
                >
                    <template #empty>
                        <EmptyState text="No endpoints match your filters.">
                            <UButton
                                label="Clear filters"
                                color="neutral"
                                variant="outline"
                                class="cursor-pointer"
                                @click="clearFilters"
                            />
                        </EmptyState>
                    </template>
                </DataTable>
            </div>

            <template #footer>
                <TablePagination
                    v-model:page="page"
                    v-model:page-size="pageSize"
                    :total="filteredEndpoints.length"
                    label="endpoints"
                />
            </template>
        </UCard>
    </div>
</template>

<script setup lang="ts">
import { useFilters } from '~/composables/useFilters'

definePageMeta({
    middleware: 'auth'
})

const { data, status, error, refresh, totalEndpoints, pausedEndpoints } = useEndpoints()

const {
    data: summary,
    status: summaryStatus,
    error: summaryError,
    refresh: refreshSummary,
    byEndpoint
} = useLogSummary()

const loadError = computed(() =>
    (!data.value && error.value) || (!summary.value && summaryError.value)
)

const loading = computed(() =>
    status.value === 'pending' || summaryStatus.value === 'pending'
)

const activeEndpoints = computed(() => {
    return data.value?.filter(endpoint => !endpoint.isPaused).length ?? 0
})

const averageUptime = computed(() => {
    let online = 0
    let total = 0

    for (const { uptime24h } of summary.value?.endpoints ?? []) {
        online += uptime24h.online
        total += uptime24h.total
    }

    if (!total) return '—'

    return `${(online / total * 100).toFixed(2)}%`
})

const endpoints = computed(() => {
    return (data.value ?? []).map(endpoint => {
        const latest = getLatestCheck(endpoint.status, byEndpoint.value[endpoint.id]?.latest)

        return {
            ...endpoint,
            statusCode: latest?.statusCode ?? null,
            responseTime: latest?.responseTime ?? null,
            lastCheck: endpoint.lastCheckAt
                ? new Date(endpoint.lastCheckAt).getTime()
                : null
        }
    })
})

const { search, selectedStatus, statuses, clearFilters, filteredData: filteredEndpoints } = useFilters(endpoints)

const page = ref(1)
const pageSize = ref(25)

const paginatedEndpoints = computed(() => {
    const start = (page.value - 1) * pageSize.value

    return filteredEndpoints.value.slice(start, start + pageSize.value)
})

watch([search, selectedStatus, pageSize], () => {
    page.value = 1
})

const refreshAll = () => Promise.all([refresh(), refreshSummary()])

usePolling(refreshAll, 5000)
</script>