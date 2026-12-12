<template>
    <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <UCard>
            <div class="flex items-center justify-between">
                <span class="text-sm text-muted">
                    Total Endpoints
                </span>
    
                <UIcon name="i-lucide-globe" class="size-5 text-muted" />
            </div>
    
            <p class="mt-3 text-3xl font-semibold">
                {{ totalEndpoints }}
            </p>
        </UCard>

        <UCard>
            <div class="flex items-center justify-between">
                <span class="text-sm text-muted">
                    Online
                </span>

                <UIcon name="i-lucide-circle-check" class="size-5 text-green-500" />
            </div>

            <p class="mt-3 text-3xl font-semibold">
                {{ onlineEndpoints }}
            </p>
        </UCard>

        <UCard>
            <div class="flex items-center justify-between">
                <span class="text-sm text-muted">
                    Offline
                </span>

                <UIcon name="i-lucide-circle-x" class="size-5 text-red-500" />
            </div>

            <p class="mt-3 text-3xl font-semibold">
                {{ offlineEndpoints }}
            </p>
        </UCard>

        <UCard>
            <div class="flex items-center justify-between">
                <span class="text-sm text-muted">
                    Avg. Response Time
                </span>

                <UIcon name="i-lucide-clock" class="size-5 text-muted" />
            </div>

            <p class="mt-3 text-3xl font-semibold">
                {{ averageResponseTime }} ms
            </p>
        </UCard>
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
const { data, status: fetchStatus, error, refresh } = await useFetch('/api/check', {
    key: 'endpoints',
    cache: 'no-store'
})

const totalEndpoints = computed(() => {
    return data.value?.length ?? 0
})

const onlineEndpoints = computed(() => {
    return data.value?.filter((item) => item.status == 'online').length ?? 0
})

const offlineEndpoints = computed(() => {
    return data.value?.filter((item) => item.status == 'offline').length ?? 0
})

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

const responseHistory = ref<ResponseTimeRecord[]>([])

const filteredHistory = computed(() => {
    const minutes = rangeMinutes[selectedRange.value] ?? 30

    const cutoff = Date.now() - minutes * 60 * 1000

    return responseHistory.value.filter(
        item => item.timestamp >= cutoff
    )
})

let interval: ReturnType<typeof setInterval> | null = null

onMounted(() => {
    watch(fetchStatus, (newStatus) => {
        if (newStatus !== 'success') return

        if (!data.value?.some(item => item.responseTime !== null)) return

        responseHistory.value.push({
            timestamp: Date.now(),
            responseTime: averageResponseTime.value
        })

        console.log('History:', responseHistory.value.length)

    }, { immediate: true })

    interval = setInterval(async () => {
        if (fetchStatus.value === 'pending') return

        console.log('Automatic check started')

        await refresh()

        console.log('Check completed:', fetchStatus.value)
    }, 5000)
})

onUnmounted(() => {
    if (interval !== null) {
        clearInterval(interval)
    }
})
</script>