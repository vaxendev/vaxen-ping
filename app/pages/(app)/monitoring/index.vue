<template>
    <MonitoringStatus
        :total="totalEndpoints"
        :online="onlineEndpoints"
        :offline="offlineEndpoints"
        :last-check="lastCheck"
    />

    <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2">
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

        <div class="flex items-center gap-3">
            <UInput
                v-model="search"
                icon="i-lucide-search"
                placeholder="Search endpoints..."
                class="w-64"
            />

            <USelect
                v-model="selectedSort"
                icon="i-lucide-arrow-down-up"
                :items="sortOptions"
                class="w-40 cursor-pointer"
            />
        </div>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4 shrink-0">
        <MonitoringCard
            v-for="endpoint in filteredEndpoints"
            :key="endpoint.url"
            :url="endpoint.url"
            :status="endpoint.status"
            :response-time="endpoint.responseTime"
            :history="responseHistory[endpoint.url] ?? []"
            :next-check-in="nextCheckIn"
            :checking="status === 'pending'"
        />
    </div>

    <div class="flex items-center justify-between gap-3 text-sm text-muted">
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
</template>

<script setup lang="ts">
const { data, status, refresh, totalEndpoints, onlineEndpoints, offlineEndpoints, lastCheck } = useEndpoints()

const { search, selectedStatus, selectedSort, statuses, sortOptions, filteredEndpoints } = useEndpointFilters(data)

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