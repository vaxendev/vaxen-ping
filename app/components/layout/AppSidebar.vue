<template>
    <UDashboardSidebar
        v-model:open="open"
        class="w-[240px] min-w-[240px] max-w-[240px] shrink-0"
        :collapsible="false"
        :resizable="false"
        toggle-side="right"
        :menu="{ title: 'Menu', description: 'Pages and account' }"
    >
        <template #header>
            <div class="flex items-center gap-3">
                <UIcon 
                    name="i-lucide-activity"
                    class="size-7 text-red-500"
                />

                <span class="text-xl font-semibold whitespace-nowrap">
                    API Monitor
                </span>
            </div>
        </template>

        <UNavigationMenu
            :items="navigationItems"
            orientation="vertical"
            color="primary"
            variant="pill"
            highlight
            highlight-color="primary"
            :ui="{
                list: 'flex flex-col gap-1',
                link: 'py-3 px-3 gap-3 rounded-lg cursor-pointer',
                linkLeadingIcon: 'size-5',
                linkLabel: 'text-sm font-medium'
            }"
        />

        <template #footer>
            <div class="flex w-full flex-col gap-3">
                <UserMenu @navigate="close" />

                <span class="text-xs text-muted">
                    API Monitor v0.1.0
                </span>
            </div>
        </template>
    </UDashboardSidebar>
</template>

<script setup lang="ts">
import type { NavigationMenuItem } from '@nuxt/ui';
import UserMenu from '~/components/layout/UserMenu.vue'

const open = ref(false)

// The sidebar itself only closes when the route changes, not on a link to the current page
const close = () => {
    open.value = false
}

const items: NavigationMenuItem[] = [
    {
        label: 'Dashboard',
        icon: 'i-lucide-layout-dashboard',
        to: '/dashboard'
    },
    {
        label: 'Endpoints',
        icon: 'i-lucide-layers',
        to: '/endpoints'
    },
    {
        label: 'Monitoring',
        icon: 'i-lucide-activity',
        to: '/monitoring'
    },
    {
        label: 'Logs',
        icon: 'i-lucide-logs',
        to: '/logs'
    },
    {
        label: 'Settings',
        icon: 'i-lucide-settings',
        to: '/settings'
    }
]

const adminItems: NavigationMenuItem[] = [
    {
        label: 'Users',
        icon: 'i-lucide-users',
        to: '/admin/users'
    }
]

const route = useRoute()

const { isAdmin } = useAuth()

const isCurrent = (path: string) => {
    return route.path === path || route.path.startsWith(`${path}/`)
}

const navigationItems = computed(() => {
    return [...items, ...isAdmin.value ? adminItems : []].map((item) => {
        const active = isCurrent(String(item.to))

        return {
            ...item,
            active,
            onSelect: close,
            class: active
                ? 'border-l-1 border-red-500 bg-primary/10'
                : 'border-l-1 border-transparent'
        }
    })
})
</script>