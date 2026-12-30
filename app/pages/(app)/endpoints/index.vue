<template>
    <div class="flex w-full min-w-0 shrink-0 flex-col gap-6 lg:h-full lg:min-h-0 lg:shrink">
        <div class="grid shrink-0 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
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
                                class="w-full sm:w-64"
                                size="lg"
                            />

                            <USelect
                                v-model="selectedStatus"
                                :items="statuses"
                                :content="{ bodyLock: false }"
                                class="w-36 cursor-pointer"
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
                />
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

const { data, refresh, totalEndpoints, pausedEndpoints } = useEndpoints()

const { data: summary, refresh: refreshSummary, byEndpoint } = useLogSummary()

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
    return (data.value ?? []).map(endpoint => ({
        ...endpoint,
        statusCode: byEndpoint.value[endpoint.id]?.latest?.statusCode ?? null,
        responseTime: byEndpoint.value[endpoint.id]?.latest?.responseTime ?? null,
        lastCheck: endpoint.lastCheckAt
            ? new Date(endpoint.lastCheckAt).getTime()
            : null
    }))
})

const { search, selectedStatus, statuses, filteredData: filteredEndpoints } = useFilters(endpoints)

const page = ref(1)
const pageSize = ref(25)

const paginatedEndpoints = computed(() => {
    const start = (page.value - 1) * pageSize.value

    return filteredEndpoints.value.slice(start, start + pageSize.value)
})

watch([search, selectedStatus, pageSize], () => {
    page.value = 1
})

usePolling(async () => {
    await Promise.all([
        refresh(),
        refreshSummary()
    ])
}, 5000)
</script>