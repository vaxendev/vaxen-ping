<template>
    <div class="flex flex-col flex-1 min-h-0 gap-3">

        <MonitoringStatus
            :total="totalEndpoints"
            :online="onlineEndpoints"
            :offline="offlineEndpoints"
            :last-check="lastCheck"
        />

        <div class="flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div class="flex flex-wrap items-center gap-2">
                <UButton
                    v-for="status in statuses"
                    :key="status.value"
                    :label="status.label"
                    :color="selectedStatus === status.value ? 'primary' : 'neutral'"
                    :variant="selectedStatus === status.value ? 'solid' : 'outline'"
                    :class="selectedStatus === status.value
                        ? 'bg-red-500 hover:bg-red-600 text-white'
                        : 'hover:bg-elevated'"
                    class="cursor-pointer px-4"
                    @click="selectedStatus = status.value"
                />
            </div>

            <div class="flex w-full min-w-0 items-center gap-2 sm:w-auto sm:gap-3">
                <UInput
                    v-model="search"
                    icon="i-lucide-search"
                    placeholder="Search endpoints..."
                    class="min-w-0 flex-1 sm:w-64 sm:flex-none"
                />

                <USelect
                    v-model="selectedSort"
                    icon="i-lucide-arrow-down-up"
                    :items="sortOptions"
                    class="w-36 shrink-0 cursor-pointer sm:w-40"
                />
            </div>
        </div>

        <div class="flex-1 min-h-0 overflow-y-auto overscroll-contain">
            <div class="grid grid-cols-1 gap-3 p-px md:grid-cols-2 lg:grid-cols-3">
                <MonitoringCard
                    v-for="endpoint in filteredEndpoints"
                    :key="endpoint.id"
                    :id="endpoint.id"
                    class="min-h-64"
                    :url="endpoint.url"
                    :status="endpoint.status"
                    :response-time="endpoint.responseTime"
                    :history="responseHistory[endpoint.id] ?? []"
                    :next-check-in="getNextCheckIn(endpoint.lastCheckAt, endpoint.interval)"
                    :is-paused="endpoint.isPaused"
                    :logs="endpointLogs[endpoint.id] ?? []"
                />
            </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3 text-sm text-muted shrink-0">
            <span>
                Showing {{ filteredEndpoints.length }} of {{ totalEndpoints }} endpoints
            </span>

            <div class="flex items-center gap-2">
                <UIcon
                    name="i-lucide-refresh-cw"
                    class="size-4"
                    :class="{ 'animate-spin': status === 'pending' }"
                />

                <span>Automatically refreshing</span>

                <span class="size-1.5 rounded-full bg-green-500" />
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">
import { useFilters } from '~/composables/useFilters'

definePageMeta({
    middleware: 'auth'
})

const { data, status, refresh, totalEndpoints, onlineEndpoints, offlineEndpoints, lastCheck } = useEndpoints()

const { data: logs, refresh: refreshLogs } = useLogs()

const responseHistory = computed(() => {
    const result: Record<string, number[]> = {}

    for (const log of [...(logs.value ?? [])].reverse()) {
        if (log.responseTime === null) continue

        const checks = result[log.endpointId] ??= []

        checks.push(log.responseTime)
    }

    for (const id of Object.keys(result)) {
        result[id] = result[id]!.slice(-20)
    }

    return result
})

const latestResponseTimes = computed(() => {
    const result: Record<string, number | null> = {}

    for (const log of logs.value ?? []) {
        if (!(log.endpointId in result)) {
            result[log.endpointId] = log.responseTime
        }
    }

    return result
})

const endpoints = computed(() => {
    return (data.value ?? []).map(endpoint => ({
        ...endpoint,
        responseTime: latestResponseTimes.value[endpoint.id] ?? null
    }))
})

const { search, selectedStatus, selectedSort, statuses, sortOptions, filteredData: filteredEndpoints } = useFilters(endpoints)

const { getNextCheckIn } = useCountdown()

usePolling(async () => {
    await Promise.all([
        refresh(),
        refreshLogs()
    ])
}, 5000)

const endpointLogs = computed(() => {
    const result: Record<string, NonNullable<typeof logs.value>> = {}

    for (const log of logs.value ?? []) {
        const checks = result[log.endpointId] ??= []

        checks.push(log)
    }

    return result
})
</script>