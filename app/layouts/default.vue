<template>
    <UDashboardGroup unit="px">
        <AppSidebar />

        <UDashboardPanel class="min-w-0">
            <template #body>
                <AppHeader />

                <slot />
            </template>
        </UDashboardPanel>
    </UDashboardGroup>
</template>