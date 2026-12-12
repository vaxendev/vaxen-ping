<template>
    <UDashboardGroup
        unit="px"
        class="h-dvh overflow-hidden"
    >
        <AppSidebar />

        <UDashboardPanel
            class="flex-1 min-w-0 min-h-0"
            :ui="{
                body: 'min-h-0 p-4 sm:p-4 gap-4 sm:gap-4 overflow-x-hidden overflow-y-auto'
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
useMonitoringEngine()
</script>