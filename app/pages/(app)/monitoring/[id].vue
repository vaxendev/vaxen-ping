<template>
    <div class="flex flex-col gap-4">
        <UButton
            v-if="!data || endpoint"
            label="Back to monitoring"
            icon="i-lucide-arrow-left"
            color="neutral"
            variant="ghost"
            to="/monitoring"
            class="self-start cursor-pointer text-muted"
        />

        <LoadError
            v-if="!data && error"
            text="Could not load the endpoint."
            :loading="status === 'pending'"
            @retry="refreshAll"
        />

        <div v-else-if="!data" class="flex flex-col gap-4" aria-busy="true">
            <USkeleton class="h-36" />
            <USkeleton class="h-28" />
            <USkeleton class="h-96" />
        </div>

        <EmptyState v-else-if="!endpoint" text="Endpoint not found">
            <UButton
                label="Back to monitoring"
                color="neutral"
                variant="outline"
                to="/monitoring"
            />
        </EmptyState>

        <template v-else>
            <EndpointDetailsHeader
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

            <LoadError
                v-if="!stats && statsError"
                text="Could not load the statistics."
                :loading="statsStatus === 'pending'"
                @retry="refreshStats()"
            />

            <div v-else class="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatsCard
                    title="Uptime (24h)"
                    :value="uptime"
                    icon="i-lucide-activity"
                    :icon-color="uptimeColor"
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
                    :icon="httpStatus.icon"
                    :icon-color="httpStatus.color"
                />
            </div>

            <EndpointResponseChart :endpoint-id="id" />

            <EndpointUptimeHistory
                v-if="stats"
                :history="stats.uptimeHistory"
            />

            <EndpointChecksTable :endpoint-id="id" />

            <EditEndpointModal
                v-model:open="editOpen"
                :endpoint-id="id"
            />
        </template>
    </div>
</template>

<script setup lang="ts">
definePageMeta({
    middleware: 'auth'
})

const route = useRoute()

const id = computed(() => String(route.params.id))

const editOpen = ref(false)

const { data, status, error, refresh } = useEndpoints()

const { user } = useAuth()

const endpoint = computed(() => {
    return data.value?.find(item => item.id === id.value)
})

const statsKey = computed(() => getLogKeys(user.value?.id, id.value).endpointStats)

const { data: stats, status: statsStatus, error: statsError, refresh: refreshStats } = useSessionFetch(
    () => `/api/endpoints/${id.value}/stats`,
    {
        key: statsKey,
        enabled: () => !!user.value,
        cache: 'no-store',
        default: useKeptData(statsKey)
    }
)

const latestCheck = computed(() => {
    return getLatestCheck(endpoint.value?.status ?? 'PENDING', stats.value?.latest)
})

const httpStatus = computed(() => {
    const status = latestCheck.value?.status

    if (status === 'ONLINE') return { icon: 'i-lucide-circle-check', color: 'text-green-500' }
    if (status === 'OFFLINE') return { icon: 'i-lucide-circle-x', color: 'text-red-500' }

    return { icon: 'i-lucide-circle-dashed', color: 'text-muted' }
})

const lastCheck = computed(() => {
    if (!endpoint.value?.lastCheckAt) return null

    return new Date(endpoint.value.lastCheckAt).getTime()
})

const avgResponse = computed(() => {
    const average = stats.value?.averageResponseTime

    return average != null ? `${average} ms` : '—'
})

const uptimeColor = computed(() => getUptimeColor(stats.value?.uptime24h ?? { online: 0, total: 0 }))

const uptime = computed(() => {
    const { online, total } = stats.value?.uptime24h ?? { online: 0, total: 0 }

    if (!total) return '—'

    return `${((online / total) * 100).toFixed(2)}%`
})

const refreshAll = () => Promise.all([
    refresh(),
    ...endpoint.value || !data.value ? [refreshStats()] : []
])

usePolling(refreshAll, 5000)
</script>