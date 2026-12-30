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
            :name="endpoint.name"
            :url="endpoint.url"
            :status="endpoint.status"
            :is-paused="endpoint.isPaused"
            :method="endpoint.method"
            :interval="endpoint.interval"
            :timeout="endpoint.timeout"
            :last-check="lastCheck"
            @edit="editOpen = true"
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
                :icon-color="statusColor"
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
            :endpoint-id="id"
        />

        <EditEndpointModal
            v-model:open="editOpen"
            :endpoint-id="id"
        />
    </div>
</template>

<script setup lang="ts">
definePageMeta({
    middleware: 'auth'
})

const route = useRoute()

const id = computed(() => String(route.params.id))

const editOpen = ref(false)

const { data, refresh } = useEndpoints()

const { user } = useAuth()

const endpoint = computed(() => {
    return data.value?.find(item => item.id === id.value)
})

const statusColor = computed(() => {
    const status = endpoint.value && getDisplayStatus(endpoint.value)

    if (status === 'ONLINE') return 'text-green-500'
    if (status === 'OFFLINE') return 'text-red-500'

    return 'text-muted'
})

const { data: stats, refresh: refreshStats } = useFetch(
    () => `/api/endpoints/${id.value}/stats`,
    {
        key: computed(() => getLogKeys(user.value?.id, id.value).endpointStats),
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
    await Promise.all([refresh(), refreshStats()])
}, 5000)
</script>