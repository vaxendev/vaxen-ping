<template>
    <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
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

   <div class="grid grid-cols-1 xl:grid-cols-3 gap-4">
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

            <ResponseTimeChart :history="filteredHistory" />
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

    <div class="grid grid-cols-1 xl:grid-cols-[7fr_3fr] gap-4">
        <UCard class="min-w-0">
            <CardHeader
                title="Endpoints"
                icon="i-lucide-layers"
                to="/endpoints"
            />

            <EndpointTable :endpoints="(data ?? []).slice(0, 3)" />
        </UCard>

        <UCard class="min-w-0">
            <CardHeader
                title="Recent Activity"
                icon="i-lucide-clock"
                to="/logs"
            />

            <RecentActivity :endpoints="(data ?? []).slice(0, 3)" />
        </UCard>
    </div>
</template>

<script setup lang="ts">
const { data, totalEndpoints, onlineEndpoints, offlineEndpoints } = useEndpoints()

const averageResponseTime = computed(() => {
    const endpoints = data.value ?? []

    const validEndpoints = endpoints.filter(
        endpoint => endpoint.responseTime !== null
    )

    if (validEndpoints.length === 0) return 0

    const totalResponseTime = validEndpoints.reduce((acc, item) => {
        acc = acc + (item.responseTime ?? 0)
        
        return acc
    }, 0)

    return Math.round(totalResponseTime / validEndpoints.length)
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

type ResponseTimeRecord = {
    timestamp: number
    responseTime: number
}

const responseHistory = useState<ResponseTimeRecord[]>('dashboard-response-history', () => [])

const filteredHistory = computed(() => {
    const minutes = rangeMinutes[selectedRange.value] ?? 30

    const cutoff = Date.now() - minutes * 60 * 1000

    return responseHistory.value.filter(
        item => item.timestamp >= cutoff
    )
})
</script>