<template>
    <div class="flex h-full w-full min-h-0 min-w-0 flex-col gap-6">
        <div class="grid shrink-0 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <StatsCard
                title="Total Checks"
                :value="totalChecks"
                icon="i-lucide-activity"
            />

            <StatsCard
                title="Successful"
                :value="successfulChecks"
                icon="i-lucide-circle-check"
                icon-color="text-green-500"
            />

            <StatsCard
                title="Failed"
                :value="failedChecks"
                icon="i-lucide-circle-x"
                icon-color="text-red-500"
            />

            <StatsCard
                title="Success Rate"
                :value="`${successRate}%`"
                icon="i-lucide-percent"
                icon-color="text-green-500"
            />
        </div>

        <UCard
            class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
            :ui="{
                header: 'shrink-0 px-4 py-3 sm:px-4',
                body: 'flex min-h-0 flex-1 flex-col overflow-hidden p-4 sm:p-4',
                footer: 'shrink-0 p-0 sm:p-0'
            }"
        >
            <template #header>
                <div class="flex items-center justify-between">
                    <h2 class="font-semibold">
                        Check History
                    </h2>
                </div>
            </template>

            <div class="flex shrink-0 flex-wrap items-center justify-between gap-3 mb-4">
                <div class="flex items-center gap-3">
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

                <div class="flex flex-wrap items-center gap-3">
                    <UInput
                        v-model="search"
                        icon="i-lucide-search"
                        placeholder="Search endpoints..."
                        color="primary"
                        variant="outline"
                        class="w-64"
                    />

                    <USelect
                        v-model="selectedRange"
                        :items="ranges"
                        icon="i-lucide-calendar-days"
                        color="neutral"
                        variant="outline"
                        class="w-44"
                        :content="{ bodyLock: false }"
                    />
                </div>
            </div>

            <div class="min-h-0 min-w-0 flex-1 overflow-hidden">
                <DataTable
                    :data="paginatedLogs"
                    mode="logs"
                />
            </div>

            <template #footer>
                <TablePagination
                    v-model:page="page"
                    v-model:page-size="pageSize"
                    :total="filteredLogs.length"
                    label="checks"
                />
            </template>
        </UCard>
    </div>
</template>

<script setup lang="ts">
import { useFilters } from '~/composables/useFilters'

const { logs } = useEndpoints()

const { search, selectedStatus, selectedRange, statuses, ranges, filteredData: filteredLogs } = useFilters(logs, 'logs')

const totalChecks = computed(() => logs.value.length)

const successfulChecks = computed(() =>
    logs.value.filter(item => item.status === 'online').length
)

const failedChecks = computed(() =>
    logs.value.filter(item => item.status === 'offline').length
)

const successRate = computed(() => {
    if (!totalChecks.value) return 0

    return Math.round(
        successfulChecks.value / totalChecks.value * 100
    )
})

const page = ref(1)
const pageSize = ref(25)

const paginatedLogs = computed(() => {
    const start = (page.value - 1) * pageSize.value

    return filteredLogs.value.slice(start, start + pageSize.value)
})

watch([search, selectedStatus, selectedRange], () => {
    page.value = 1
})
</script>