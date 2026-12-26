<template>
    <div class="flex flex-1 min-h-0 flex-col gap-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 shrink-0">
            <StatsCard
                title="Total Endpoints"
                :value="totalEndpoints"
                icon="i-lucide-globe"
            />

            <StatsCard
                title="Online"
                :value="onlineEndpoints"
                icon="i-lucide-circle-check"
                icon-color="text-green-500"
            />

            <StatsCard
                title="Offline"
                :value="offlineEndpoints"
                icon="i-lucide-circle-x"
                icon-color="text-red-500"
            />

            <StatsCard
                title="Avg. Response Time"
                :value="`${averageResponseTime} ms`"
                icon="i-lucide-clock"
            />
        </div>

        <div class="grid grid-cols-1 xl:grid-cols-3 gap-4 shrink-0">
            <UCard class="xl:col-span-2">
                <div class="flex items-center justify-between">
                    <div>
                        <h2 class="text-lg font-semibold">
                            Response Time
                        </h2>

                        <p class="text-sm text-muted">
                            Average response time over time.
                        </p>
                    </div>

                    <USelect
                        v-model="selectedRange"
                        :items="timeRanges"
                        :content="{ bodyLock: false }"
                        class="w-40 cursor-pointer"
                    />
                </div>

                <ResponseTimeChart :history="series?.points ?? []" />
            </UCard>

            <UCard>
                <h2 class="text-lg font-semibold">
                    Endpoint Status
                </h2>

                <EndpointStatusChart
                    :online="onlineEndpoints"
                    :offline="offlineEndpoints"
                />
            </UCard>
        </div>

        <div class="grid grid-cols-1 xl:grid-cols-[7fr_3fr] gap-4 flex-1 min-h-0">
            <UCard class="min-w-0 h-full">
                <CardHeader
                    title="Endpoints"
                    icon="i-lucide-layers"
                    to="/endpoints"
                />

                <DataTable :data="endpoints.slice(0, 3)" />
            </UCard>

            <UCard class="min-w-0 h-full">
                <CardHeader
                    title="Recent Activity"
                    icon="i-lucide-clock"
                    to="/logs"
                />

                <RecentActivity :endpoints="recentActivity" />
            </UCard>
        </div>
    </div>
</template>

<script setup lang="ts">
definePageMeta({
    middleware: 'auth'
})

const { data, refresh, totalEndpoints, onlineEndpoints, offlineEndpoints } = useEndpoints()

const { data: summary, refresh: refreshSummary, averageResponseTime, byEndpoint } = useLogSummary()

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

const recentActivity = computed(() => {
    return (summary.value?.recent ?? []).map(log => ({
        ...log,
        lastCheck: new Date(log.checkedAt).getTime()
    }))
})

const timeRanges = [
    'Last 30 minutes',
    'Last 1 hour',
    'Last 24 hours',
    'Last 7 days'
]

const selectedRange = ref('Last 30 minutes')

const rangeMinutes: Record<string, number> = {
    'Last 30 minutes': 30,
    'Last 1 hour': 60,
    'Last 24 hours': 1440,
    'Last 7 days': 10080
}

const range = computed(() => rangeMinutes[selectedRange.value] ?? 30)

const { data: series, refresh: refreshSeries } = useLogSeries(range)

usePolling(async () => {
    await Promise.all([refresh(), refreshSummary(), refreshSeries()])
}, 5000)
</script>