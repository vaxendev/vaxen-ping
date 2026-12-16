<template>
    <div class="flex h-full w-full min-h-0 min-w-0 flex-col gap-6">
        <div class="grid shrink-0 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <StatsCard
                title="Total Endpoints"
                :value="totalEndpoints"
                icon="i-lucide-globe"
            />

            <StatsCard
                title="Active Monitoring"
                value="—"
                icon="i-lucide-activity"
                icon-color="text-green-500"
            />

            <StatsCard
                title="Paused"
                value="—"
                icon="i-lucide-circle-pause"
                icon-color="text-yellow-500"
            />

            <StatsCard
                title="Avg. Uptime (24h)"
                value="—"
                icon="i-lucide-chart-no-axes-combined"
            />
        </div>

        <UCard
            class="flex min-h-0 min-w-0 flex-1 flex-col"
            :ui="{
                body: 'flex min-h-0 flex-1 flex-col overflow-hidden',
                footer: 'shrink-0 p-0 sm:p-0'
            }"
        >
            <div class="shrink-0">
                <CardHeader
                    title="All Endpoints"
                    icon="i-lucide-layers"
                    description="All your monitored endpoints in one place."
                >
                    <template #actions>
                        <div class="flex items-center flex-wrap gap-3">
                            <UInput
                                v-model="search"
                                icon="i-lucide-search"
                                placeholder="Search endpoints..."
                                class="w-64"
                                size="lg"
                            />

                            <USelect
                                v-model="selectedStatus"
                                :items="statuses"
                                :content="{ bodyLock: false }"
                                class="w-36 cursor-pointer"
                                size="lg"
                            />
                        </div>
                    </template>
                </CardHeader>
            </div>

            <div class="min-h-0 min-w-0 flex-1 overflow-hidden">
                <DataTable
                    :data="paginatedEndpoints"
                    selectable
                />
            </div>

            <template #footer>
                <TablePagination
                    v-model:page="page"
                    v-model:page-size="pageSize"
                    :total="filteredEndpoints.length"
                    label="endpoints"
                />
            </template>
        </UCard>
    </div>
</template>

<script setup lang="ts">
import { useFilters } from '~/composables/useFilters'

const { data } = useEndpoints()

const { search, selectedStatus, statuses, filteredData: filteredEndpoints } = useFilters(data)

const totalEndpoints = computed(() => data.value?.length ?? 0)

const page = ref(1)
const pageSize = ref(25)

const paginatedEndpoints = computed(() => {
    const start = (page.value - 1) * pageSize.value

    return filteredEndpoints.value.slice(start, start + pageSize.value)
})

watch([search, selectedStatus], () => {
    page.value = 1
})
</script>