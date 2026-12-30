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

const { isAdmin } = useAuth()

const pages = computed(() => [
    { label: 'Dashboard', icon: 'i-lucide-layout-dashboard', to: '/dashboard' },
    { label: 'Endpoints', icon: 'i-lucide-layers', to: '/endpoints' },
    { label: 'Monitoring', icon: 'i-lucide-activity', to: '/monitoring' },
    { label: 'Logs', icon: 'i-lucide-logs', to: '/logs' },
    { label: 'Settings', icon: 'i-lucide-settings', to: '/settings' },
    { label: 'My account', icon: 'i-lucide-user-round', to: '/account' },
    { label: 'Security & sessions', icon: 'i-lucide-shield-check', to: '/account/security' },
    ...isAdmin.value ? [{ label: 'Users', icon: 'i-lucide-users', to: '/admin/users' }] : []
])

const groups = computed(() => [
    {
        id: 'endpoints',
        label: 'Endpoints',
        items: endpointItems.value
    },
    {
        id: 'pages',
        label: 'Pages',
        items: pages.value.map(page => ({ ...page, active: false }))
    }
])
</script>
