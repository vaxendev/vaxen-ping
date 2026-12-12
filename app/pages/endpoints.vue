<template>
    <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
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

    <UCard class="min-w-0">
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

        <EndpointTable :endpoints="filteredEndpoints" selectable />
    </UCard>
</template>

<script setup lang="ts">
const { data } = await useFetch('/api/check', {
    key: 'endpoints',
    cache: 'no-store'
})

const totalEndpoints = computed(() => {
    return data.value?.length ?? 0
})

const search = ref('')

const statuses = ['All Status', 'Online', 'Offline']

const selectedStatus = ref('All Status')

const filteredEndpoints = computed(() => {
    const query = search.value.trim().toLowerCase()

    return (data.value ?? []).filter(item => {
        const matchesSearch =
            item.url.toLowerCase().includes(query)

        const matchesStatus =
            selectedStatus.value === 'All Status' ||
            item.status === selectedStatus.value.toLowerCase()

        return matchesSearch && matchesStatus
    })
})
</script>