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
                    :name="endpoint.name"
                    :url="endpoint.url"
                    :status="endpoint.status"
                    :response-time="endpoint.responseTime"
                    :history="byEndpoint[endpoint.id]?.responseTimes ?? []"
                    :next-check-in="getNextCheckIn(endpoint.lastCheckAt, endpoint.interval)"
                    :is-paused="endpoint.isPaused"
                    :uptime="byEndpoint[endpoint.id]?.uptime24h ?? { online: 0, total: 0 }"
                    :blocks="byEndpoint[endpoint.id]?.uptime24h.blocks ?? unknownBlocks"
                    @edit="openEdit(endpoint)"
                    @delete="openDelete(endpoint)"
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
                    data-allow-mismatch="class"
                />

                <span>Automatically refreshing</span>

                <span class="size-1.5 rounded-full bg-green-500" />
            </div>
        </div>

        <EditEndpointModal
            v-model:open="editOpen"
            :endpoint-id="selectedEndpoint?.id ?? null"
        />

        <DeleteEndpointModal
            v-model:open="deleteOpen"
            :endpoint="selectedEndpoint"
        />
    </div>
</template>

<script setup lang="ts">
import { useFilters } from '~/composables/useFilters'

definePageMeta({
    middleware: 'auth'
})

const { data, status, refresh, totalEndpoints, onlineEndpoints, offlineEndpoints, lastCheck } = useEndpoints()

const { refresh: refreshSummary, byEndpoint } = useLogSummary()

const unknownBlocks = Array.from({ length: 24 }, () => 'unknown' as const)

const endpoints = computed(() => {
    return (data.value ?? []).map(endpoint => ({
        ...endpoint,
        responseTime: byEndpoint.value[endpoint.id]?.latest?.responseTime ?? null
    }))
})

const { search, selectedStatus, selectedSort, statuses, sortOptions, filteredData: filteredEndpoints } = useFilters(endpoints)

type SelectedEndpoint = { id: string, name: string, url: string }

const selectedEndpoint = ref<SelectedEndpoint | null>(null)
const editOpen = ref(false)
const deleteOpen = ref(false)

const openEdit = (endpoint: SelectedEndpoint) => {
    selectedEndpoint.value = endpoint
    editOpen.value = true
}

const openDelete = (endpoint: SelectedEndpoint) => {
    selectedEndpoint.value = endpoint
    deleteOpen.value = true
}

const { getNextCheckIn } = useCountdown()

usePolling(async () => {
    await Promise.all([
        refresh(),
        refreshSummary()
    ])
}, 5000)
</script>