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
            :last-check="lastCheck"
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
                :value="latestCheck?.responseTime != null ? `${latestCheck.responseTime} ms` : '—'"
                icon="i-lucide-clock"
            />

            <StatsCard
                title="Avg. Response"
                :value="avgResponse"
                icon="i-lucide-chart-no-axes-combined"
            />

            <StatsCard
                title="HTTP Status"
                :value="latestCheck?.statusCode ?? '—'"
                icon="i-lucide-circle-check"
                :icon-color="endpoint.status === 'ONLINE' ? 'text-green-500' : endpoint.status === 'OFFLINE' ? 'text-red-500' : 'text-muted'"
            />
        </div>

        <EndpointResponseChart
            v-if="endpoint"
            :endpoint-id="id"
        />

        <EndpointUptimeHistory
            v-if="endpoint"
            :history="stats?.uptimeHistory ?? []"
        />

        <EndpointChecksTable
            v-if="endpoint"
            :checks="endpointChecks"
        />
    </div>
</template>

<script setup lang="ts">
definePageMeta({
    middleware: 'auth'
})

const route = useRoute()

const id = computed(() => String(route.params.id))

const { data, refresh } = useEndpoints()

const { user } = useAuth()

const endpoint = computed(() => {
    return data.value?.find(item => item.id === id.value)
})

const { data: stats, refresh: refreshStats } = useFetch(
    () => `/api/endpoints/${id.value}/stats`,
    {
        key: computed(() => getLogKeys(user.value?.id, id.value).endpointStats),
        cache: 'no-store'
    }
)

const { data: logs, refresh: refreshLogs } = useFetch(
    () => `/api/endpoints/${id.value}/logs`,
    {
        key: 'endpoint-details-logs',
        cache: 'no-store'
    }
)

const latestCheck = computed(() => {
    return stats.value?.latest ?? null
})

const lastCheck = computed(() => {
    if (!endpoint.value?.lastCheckAt) return null

    return new Date(endpoint.value.lastCheckAt).getTime()
})

const endpointChecks = computed(() => {
    return (logs.value ?? []).map(log => ({
        ...log,
        url: endpoint.value?.url ?? '',
        lastCheck: new Date(log.checkedAt).getTime()
    }))
})

const avgResponse = computed(() => {
    const average = stats.value?.averageResponseTime

    return average != null ? `${average} ms` : '—'
})

const uptime = computed(() => {
    const { online, total } = stats.value?.uptime24h ?? { online: 0, total: 0 }

    if (!total) return '—'

    return `${((online / total) * 100).toFixed(2)}%`
})

usePolling(async () => {
    await Promise.all([refresh(), refreshStats(), refreshLogs()])
}, 5000)
</script>