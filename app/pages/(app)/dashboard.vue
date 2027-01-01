<template>
    <LoadError
        v-if="loadError"
        text="Could not load the dashboard."
        :loading="loading"
        @retry="refreshAll"
    />

    <div
        v-else-if="!data || !summary"
        class="flex shrink-0 flex-col gap-4"
        aria-busy="true"
    >
        <div class="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <USkeleton v-for="index in 4" :key="index" class="h-28" />
        </div>

        <USkeleton class="h-80" />
        <USkeleton class="h-64" />
    </div>

    <FirstEndpoint
        v-else-if="!data.length"
        class="-mx-4"
        description="Response times, status and recent activity appear here after the first check."
    />

    <div v-else class="flex shrink-0 grow flex-col gap-4">
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-4 shrink-0">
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
                :value="averageResponseTime !== null ? `${averageResponseTime} ms` : '—'"
                icon="i-lucide-clock"
            />
        </div>

        <div class="grid grid-cols-1 xl:grid-cols-3 gap-4 shrink-0">
            <UCard class="min-w-0 xl:col-span-2">
                <div class="flex flex-wrap items-center justify-between gap-3">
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
                        aria-label="Time range"
                        class="w-40 cursor-pointer"
                    />
                </div>

                <ResponseTimeChart
                    :history="series?.points"
                    :failed="!!seriesError"
                    :loading="seriesStatus === 'pending'"
                    @retry="refreshSeries()"
                />
            </UCard>

            <UCard>
                <h2 class="text-lg font-semibold">
                    Endpoint Status
                </h2>

                <EndpointStatusChart
                    :total="totalEndpoints"
                    :online="onlineEndpoints"
                    :offline="offlineEndpoints"
                />
            </UCard>
        </div>

        <div class="grid grid-cols-1 xl:grid-cols-[7fr_3fr] gap-4 grow">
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

const { data, status, error, refresh, totalEndpoints, onlineEndpoints, offlineEndpoints } = useEndpoints()

const {
    data: summary,
    status: summaryStatus,
    error: summaryError,
    refresh: refreshSummary,
    averageResponseTime,
    byEndpoint
} = useLogSummary()

const loadError = computed(() =>
    (!data.value && error.value) || (!summary.value && summaryError.value)
)

const loading = computed(() =>
    status.value === 'pending' || summaryStatus.value === 'pending'
)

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

const { data: series, status: seriesStatus, error: seriesError, refresh: refreshSeries } = useLogSeries(range)

const refreshAll = () => Promise.all([refresh(), refreshSummary(), refreshSeries()])

usePolling(refreshAll, 5000)
</script>