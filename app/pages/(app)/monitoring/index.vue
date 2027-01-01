<template>
    <LoadError
        v-if="loadError"
        text="Could not load your endpoints."
        :loading="loading"
        @retry="refreshAll"
    />

    <div v-else-if="!data || !summary" class="flex flex-col gap-3" aria-busy="true">
        <USkeleton class="h-16" />

        <div class="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            <USkeleton v-for="index in 3" :key="index" class="h-64" />
        </div>
    </div>

    <div v-else class="flex flex-col flex-1 min-h-0 gap-3">
        <MonitoringStatus
            v-if="data.length || error"
            :state="getMonitoringState(data, fetchedAt, !!error)"
            :total="totalEndpoints"
            :online="onlineEndpoints"
            :offline="offlineEndpoints"
            :last-check="lastCheck"
        />

        <FirstEndpoint
            v-if="!data.length"
            class="-mx-3 mt-1"
            description="Status, response time and uptime appear here after the first check."
        />

        <div v-else class="flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div class="flex flex-wrap items-center gap-2">
                <UButton
                    v-for="status in statuses"
                    :key="status.value"
                    :label="status.label"
                    :aria-pressed="selectedStatus === status.value"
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
                    aria-label="Search endpoints"
                    class="min-w-0 flex-1 sm:w-64 sm:flex-none"
                />

                <USelect
                    v-model="selectedSort"
                    icon="i-lucide-arrow-down-up"
                    :items="sortOptions"
                    aria-label="Sort endpoints"
                    class="w-36 shrink-0 cursor-pointer sm:w-40"
                />
            </div>
        </div>

        <div v-if="data.length" class="flex-1 min-h-0 overflow-y-auto overscroll-contain">
            <EmptyState v-if="!filteredEndpoints.length" text="No endpoints match your filters.">
                <UButton
                    label="Clear filters"
                    color="neutral"
                    variant="outline"
                    class="cursor-pointer"
                    @click="clearFilters"
                />
            </EmptyState>

            <div v-else class="grid grid-cols-1 gap-3 p-px md:grid-cols-2 lg:grid-cols-3">
                <MonitoringCard
                    v-for="endpoint in filteredEndpoints"
                    :key="endpoint.id"
                    :id="endpoint.id"
                    class="min-h-64"
                    :name="endpoint.name"
                    :url="endpoint.url"
                    :status="endpoint.status"
                    :status-code="endpoint.statusCode"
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

        <div
            v-if="data.length"
            class="flex flex-wrap items-center justify-between gap-3 text-sm text-muted shrink-0"
        >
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

                <span>{{ error ? 'Could not refresh, trying again' : 'Automatically refreshing' }}</span>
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

const { data, status, error, refresh, fetchedAt, totalEndpoints, onlineEndpoints, offlineEndpoints, lastCheck } = useEndpoints()

const {
    data: summary,
    status: summaryStatus,
    error: summaryError,
    refresh: refreshSummary,
    byEndpoint
} = useLogSummary()

const loadError = computed(() =>
    (!data.value && error.value) || (!summary.value && summaryError.value)
)

const loading = computed(() =>
    status.value === 'pending' || summaryStatus.value === 'pending'
)

const unknownBlocks = Array.from({ length: 24 }, () => 'unknown' as const)

const endpoints = computed(() => {
    return (data.value ?? []).map(endpoint => {
        const latest = getLatestCheck(endpoint.status, byEndpoint.value[endpoint.id]?.latest)

        return {
            ...endpoint,
            statusCode: latest?.statusCode ?? null,
            responseTime: latest?.responseTime ?? null
        }
    })
})

const { search, selectedStatus, selectedSort, statuses, sortOptions, clearFilters, filteredData: filteredEndpoints } = useFilters(endpoints)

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

const refreshAll = () => Promise.all([refresh(), refreshSummary()])

usePolling(refreshAll, 5000)
</script>