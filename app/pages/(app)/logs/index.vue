<template>
    <LoadError
        v-if="!data && error"
        text="Could not load the logs."
        :loading="requestStatus === 'pending'"
        @retry="refresh()"
    />

    <div v-else-if="!data" class="flex flex-col gap-6" aria-busy="true">
        <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <USkeleton v-for="index in 4" :key="index" class="h-28" />
        </div>

        <USkeleton class="h-96" />
    </div>

    <div v-else class="flex w-full min-w-0 shrink-0 flex-col gap-6 lg:h-full lg:min-h-0 lg:shrink">
        <div class="grid shrink-0 grid-cols-2 lg:grid-cols-4 gap-3">
            <StatsCard
                title="Total Checks"
                :value="counts.total"
                icon="i-lucide-activity"
            />

            <StatsCard
                title="Successful"
                :value="counts.online"
                icon="i-lucide-circle-check"
                icon-color="text-green-500"
            />

            <StatsCard
                title="Failed"
                :value="counts.offline"
                icon="i-lucide-circle-x"
                icon-color="text-red-500"
            />

            <StatsCard
                title="Success Rate"
                :value="successRate"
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

                <div class="flex w-full flex-wrap items-center gap-3 sm:w-auto">
                    <UInput
                        v-model="search"
                        icon="i-lucide-search"
                        placeholder="Search endpoints..."
                        aria-label="Search logs by endpoint"
                        maxlength="200"
                        color="primary"
                        variant="outline"
                        class="w-full sm:w-64"
                    />

                    <USelect
                        v-model="selectedRange"
                        :items="ranges"
                        aria-label="Time range"
                        icon="i-lucide-calendar-days"
                        color="neutral"
                        variant="outline"
                        class="w-44"
                        :content="{ bodyLock: false }"
                    />
                </div>
            </div>

            <div class="flex min-h-0 min-w-0 flex-1 flex-col">
                <DataTable
                    :data="logs"
                    mode="logs"
                >
                    <template #empty>
                        <EmptyState :text="emptyText" />
                    </template>
                </DataTable>
            </div>

            <template #footer>
                <TablePagination
                    v-model:page="page"
                    v-model:page-size="pageSize"
                    :total="total"
                    label="checks"
                />
            </template>
        </UCard>
    </div>
</template>

<script setup lang="ts">
definePageMeta({
    middleware: 'auth'
})

const {
    data,
    status: requestStatus,
    error,
    items,
    total,
    counts,
    refresh,
    search,
    selectedStatus,
    selectedRange,
    statuses,
    ranges,
    page,
    pageSize
} = useLogList()

const emptyText = computed(() => {
    if (search.value.trim() || selectedStatus.value !== 'all') return 'No checks match your filters.'

    return selectedRange.value ? 'No checks in this time range.' : 'No checks yet.'
})

const logs = computed(() => {
    return items.value.map(log => ({
        ...log,
        lastCheck: new Date(log.checkedAt).getTime()
    }))
})

const successRate = computed(() => {
    if (!counts.value.total) return '—'

    return `${Number(((counts.value.online / counts.value.total) * 100).toFixed(1))}%`
})

usePolling(async () => {
    await refresh()
}, 5000)
</script>