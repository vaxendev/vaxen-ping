<template>
    <div class="flex flex-col flex-1 min-h-0 gap-3 lg:[@media(max-height:719px)]:gap-2">

        <MonitoringStatus
            class="lg:[@media(max-height:719px)]:[&>[data-slot=body]]:py-1"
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

        <div class="flex-1 min-h-0 overflow-y-auto overscroll-contain lg:[container-type:size]">
            <div class="grid grid-cols-1 gap-3 p-px md:grid-cols-2 lg:grid-cols-3">
                <MonitoringCard
                    v-for="endpoint in filteredEndpoints"
                    :key="endpoint.url"
                    class="lg:min-h-[calc(50cqh_-_0.375rem_-_1px)]"
                    :url="endpoint.url"
                    :status="endpoint.status"
                    :response-time="endpoint.responseTime"
                    :history="responseHistory[endpoint.url] ?? []"
                    :next-check-in="nextCheckIn"
                    :checking="status === 'pending'"
                />
            </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm text-muted shrink-0">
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

const { data, status, refresh, totalEndpoints, onlineEndpoints, offlineEndpoints, lastCheck } = useEndpoints()

const { search, selectedStatus, selectedSort, statuses, sortOptions, filteredData: filteredEndpoints } = useFilters(data)

const responseHistory = computed(() => {
    const result: Record<string, number[]> = {}

    for (const [url, checks] of Object.entries(history.value)) {
        result[url] = checks
            .map(check => check.responseTime)
            .filter((time): time is number => time !== null)
            .slice(-20)
    }

    return result
})

const { history } = useEndpointHistory()
const nextCheckIn = useState('monitoring-next-check-in', () => 60)
</script>
