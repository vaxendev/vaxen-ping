<template>
    <div class="flex flex-col gap-4">
        <UButton
            label="Back to monitoring"
            icon="i-lucide-arrow-left"
            color="neutral"
            variant="ghost"
            to="/monitoring"
            class="self-start cursor-pointer text-muted"
        />

        <EndpointDetailsHeader
            v-if="endpoint"
            :url="endpoint.url"
            :status="endpoint.status"
            :last-check="endpoint.lastCheck"
        />

        <div
            v-if="endpoint"
            class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
        >
            <StatsCard
                title="Uptime (24h)"
                :value="uptime"
                icon="i-lucide-activity"
                icon-color="text-green-500"
            />

            <StatsCard
                title="Response Time"
                :value="endpoint.responseTime !== null ? `${endpoint?.responseTime} ms` : '-'"
                icon="i-lucide-clock"
            />

            <StatsCard
                title="Avg. Response"
                :value="avgResponse"
                icon="i-lucide-chart-no-axes-combined"
            />

            <StatsCard
                title="HTTP Status"
                :value="endpoint.statusCode ?? '—'"
                icon="i-lucide-circle-check"
                :icon-color="endpoint.status === 'online' ? 'text-green-500' : 'text-red-500'"
            />
        </div>

        <EndpointResponseChart 
            v-if="endpoint" 
            :history="endpointHistory"
        />

        <EndpointUptimeHistory
            v-if="endpoint"
            :checks="endpointChecks"
        />

        <EndpointChecksTable
            v-if="endpoint"
            :checks="endpointChecks"
        />
    </div>
</template>

<script setup lang="ts">
const route = useRoute()

const { data } = useEndpoints()

const { getUptime } = useEndpointUptime()

const id = computed(() => route.params.id)

const endpoint = computed(() => {
    return data.value?.find(item => {
        return new URL(item.url).hostname === id.value
    })
})

const { history } = useEndpointHistory()

const endpointChecks = computed(() => {
    if (!endpoint.value) return []

    return history.value[endpoint.value.url] ?? []
})

const endpointHistory = computed(() => {
    return endpointChecks.value.flatMap(check => 
        check.responseTime === null ? [] : [{
            responseTime: check.responseTime,
            lastCheck: check.lastCheck  
        }]
    )
})

const avgResponse = computed(() => {
    const times = endpointHistory.value.map(item => item.responseTime)

    if (!times.length) return '—'
    
    const avg = Math.round(
        times.reduce((sum, time) => sum + time, 0) / times.length
    )

    return `${avg} ms`
})

const uptime = computed(() => {
    if (!endpoint.value) return '—'

    const value = getUptime(endpoint.value.url)

    return value === null ? '—' : `${value.toFixed(2)}%`
})
</script>