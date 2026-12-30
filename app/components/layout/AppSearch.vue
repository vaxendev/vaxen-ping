<template>
    <UDashboardSearch
        title="Search"
        description="Go to an endpoint or a page."
        placeholder="Search endpoints and pages..."
        :color-mode="false"
        :groups="groups"
        :ui="{ itemLabelBase: 'truncate' }"
    />
</template>

<script setup lang="ts">
type SearchItem = { label: string, suffix: string, icon: string, to: string, active: boolean }

const { data } = useEndpoints()

// Polling replaces the endpoints every few seconds. A new list would move the
// highlight back to the first result, so an unchanged one is kept.
const endpointItems = computed<SearchItem[]>((previous) => {
    const items = (data.value ?? []).map(endpoint => ({
        label: endpoint.name,
        suffix: endpoint.url,
        icon: 'i-lucide-globe',
        to: `/monitoring/${endpoint.id}`,
        active: false
    }))

    return JSON.stringify(items) === JSON.stringify(previous) ? previous! : items
})

const pages = [
    { label: 'Dashboard', icon: 'i-lucide-layout-dashboard', to: '/dashboard' },
    { label: 'Endpoints', icon: 'i-lucide-layers', to: '/endpoints' },
    { label: 'Monitoring', icon: 'i-lucide-activity', to: '/monitoring' },
    { label: 'Logs', icon: 'i-lucide-logs', to: '/logs' },
    { label: 'Settings', icon: 'i-lucide-settings', to: '/settings' }
]

const groups = computed(() => [
    {
        id: 'endpoints',
        label: 'Endpoints',
        items: endpointItems.value
    },
    {
        id: 'pages',
        label: 'Pages',
        items: pages.map(page => ({ ...page, active: false }))
    }
])
</script>
