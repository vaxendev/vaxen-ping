<template>
    <UDashboardGroup
        unit="px"
        class="h-dvh overflow-hidden"
    >
        <AppSidebar />

        <UDashboardPanel
            class="flex-1 min-w-0 min-h-0"
            :ui="{
                body: route.name === 'monitoring'
                    ? 'min-h-0 p-3 sm:p-3 gap-3 sm:gap-3 overflow-hidden lg:[@media(max-height:719px)]:gap-2 lg:[@media(max-height:719px)]:py-2'
                    : 'min-h-0 p-4 sm:p-4 gap-4 sm:gap-4 overflow-x-hidden overflow-y-auto'
            }"
        >
            <template #body>
                <AppHeader />

                <slot />
            </template>
        </UDashboardPanel>
    </UDashboardGroup>
</template>

<script setup lang="ts">
const route = useRoute()

useMonitoringEngine()
</script>
