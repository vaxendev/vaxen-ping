<template>
    <UDashboardGroup
        unit="px"
        class="h-dvh overflow-hidden"
    >
        <AppSidebar />

        <AppSearch />

        <UDashboardPanel
            class="flex-1 min-w-0 min-h-0"
            :ui="{
                body: route.name === 'monitoring'
                    ? 'min-h-0 p-3 sm:p-3 gap-3 sm:gap-3 overflow-hidden lg:[@media(max-height:719px)]:gap-2 lg:[@media(max-height:719px)]:py-2'
                    : 'min-h-0 p-4 sm:p-4 gap-4 sm:gap-4 overflow-x-hidden overflow-y-auto'
            }"
        >
            <template #body>
                <AppHeader ref="header" />

                <slot />
            </template>
        </UDashboardPanel>
    </UDashboardGroup>
</template>

<script setup lang="ts">
import type { ComponentPublicInstance } from 'vue'

const route = useRoute()

const { redirectIfSignedOut } = useAuth()

const { error } = useEndpoints()

// Failed polls keep the old data, so an ended session would otherwise go unnoticed
watch(error, error => error && redirectIfSignedOut(error))

const header = useTemplateRef<ComponentPublicInstance>('header')

// The panel scrolls instead of the window, so the router does not reset it
watch(() => route.path, () => {
    header.value?.$el.parentElement?.scrollTo(0, 0)
}, { flush: 'post' })
</script>
