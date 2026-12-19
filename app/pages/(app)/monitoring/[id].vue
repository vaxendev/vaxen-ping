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
definePageMeta({
    middleware: 'auth'
})

const route = useRoute()

const id = computed(() => String(route.params.id))

const { data, refresh } = useEndpoints()

const { now } = useCountdown()

const endpoint = computed(() => {
    return data.value?.find(item => item.id === id.value)
})

const { data: logs, refresh: refreshLogs } = useFetch(
    () => `/api/endpoints/${id.value}/logs`,
    {
        key: 'endpoint-details-logs',
        cache: 'no-store'
    }
)

const latestCheck = computed(() => {
    return logs.value?.[0] ?? null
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

const endpointHistory = computed(() => {
    return [...endpointChecks.value].reverse().flatMap(check =>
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
    const cutoff = now.value - 24 * 60 * 60 * 1000

    const checks = endpointChecks.value.filter(check =>
        check.lastCheck >= cutoff &&
        check.status !== 'PENDING'
    )

    if (!checks.length) return '—'

    const successful = checks.filter(check =>
        check.status === 'ONLINE'
    ).length

    return `${((successful / checks.length) * 100).toFixed(2)}%`
})

usePolling(async () => {
    await Promise.all([refresh(), refreshLogs()])
}, 5000)
</script>