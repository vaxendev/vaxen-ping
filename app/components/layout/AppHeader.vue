<template>
    <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex min-w-0 grow basis-60 items-start gap-2">
            <UDashboardSidebarToggle
                size="lg"
                class="-ms-2 cursor-pointer"
            />

            <div class="min-w-0">
                <h1 class="text-2xl font-semibold tracking-tight sm:text-3xl">
                    {{ currentPage.title }}
                </h1>

                <p class="mt-1 text-sm text-muted">
                    {{ currentPage.description }}
                </p>
            </div>
        </div>

        <div
            v-if="route.path === '/dashboard'"
            class="flex w-full items-center gap-3 sm:w-auto"
        >
            <UDashboardSearchButton
                label="Search"
                size="lg"
                class="min-w-0 flex-1 cursor-pointer sm:w-64 sm:flex-none"
            />

            <UButton
                icon="i-lucide-refresh-ccw"
                color="neutral"
                variant="outline"
                size="lg"
                square
                class="cursor-pointer"
                aria-label="Refresh"
                @click="refreshData"
                :loading="pending"
            />

            <UButton
                v-if="!isEmpty"
                icon="i-lucide-play"
                label="Check now"
                size="lg"
                class="bg-red-500 hover:bg-red-600 text-white cursor-pointer"
                @click="checkNow"
                :loading="checking"
                :disabled="!canCheck"
            />
        </div>

        <div
            v-if="route.path === '/monitoring' || route.path.startsWith('/monitoring/')"
            class="flex items-center gap-3"
        >
            <UButton
                icon="i-lucide-refresh-ccw"
                color="neutral"
                variant="outline"
                size="lg"
                square
                class="cursor-pointer"
                aria-label="Refresh"
                @click="refreshData"
                :loading="pending"
            />

            <UButton
                v-if="!isEmpty"
                icon="i-lucide-play"
                label="Check now"
                size="lg"
                class="bg-red-500 hover:bg-red-600 text-white cursor-pointer"
                @click="checkNow"
                :loading="checking"
                :disabled="!canCheck"
            />
        </div>

        <div
            v-if="route.path === '/endpoints'"
            class="flex items-center gap-3"
        >
            <UButton
                icon="i-lucide-refresh-ccw"
                color="neutral"
                variant="outline"
                size="lg"
                square
                class="cursor-pointer"
                aria-label="Refresh"
                @click="refreshData"
                :loading="pending"
            />

            <AddEndpointModal v-if="!isEmpty" />
        </div>
    </div>
</template>

<script setup lang="ts">
const route = useRoute()

const pages: Record<string, {
    title: string
    description: string
}> = {
    '/dashboard': {
        title: 'Dashboard',
        description: 'Monitor your endpoints and track performance.'
    },
    '/endpoints': {
        title: 'Endpoints',
        description: 'Manage your monitored endpoints.'
    },
    '/monitoring': {
        title: 'Monitoring',
        description: 'Track endpoint availability and performance.'
    },
    '/logs': {
        title: 'Logs',
        description: 'View your endpoint check history.'
    },
    '/settings': {
        title: 'Settings',
        description: 'Manage your application preferences.'
    },
    '/account': {
        title: 'My account',
        description: 'Manage your username and email.'
    },
    '/account/security': {
        title: 'Security & sessions',
        description: 'Change your password and manage your sessions.'
    },
    '/admin/users': {
        title: 'Users',
        description: 'Manage accounts and endpoint limits.'
    }
}

const currentPage = computed(() => {
    if (route.path.startsWith('/monitoring/')) {
        return {
            title: 'Endpoint Details',
            description: 'View endpoint availability and performance.'
        }
    }

    return pages[route.path] ?? {
        title: 'VaxenPing',
        description: ''
    }
})

useHead({
    title: () => currentPage.value.title
})

const { data: endpoints, error: endpointsError } = useEndpoints()

const isEmpty = computed(() => !endpointsError.value && endpoints.value?.length === 0)

const canCheck = computed(() => (endpoints.value ?? []).some(endpoint =>
    !endpoint.isPaused && (!route.params.id || endpoint.id === route.params.id)
))

const pending = ref(false)
const checking = ref(false)

const { user, redirectIfSignedOut } = useAuth()

const toast = useToast()

const endpointsKey = computed(() =>
    `endpoints:${user.value?.id ?? 'guest'}`
)

const logKeys = computed(() => {
    const endpointId = route.params.id

    return Object.values(getLogKeys(
        user.value?.id,
        endpointId ? String(endpointId) : undefined
    ))
})

const refreshData = async () => {
    if (pending.value) return

    pending.value = true

    try {
        await refreshNuxtData([
            endpointsKey.value,
            ...logKeys.value
        ])
    } finally {
        pending.value = false
    }
}

const checkNow = async () => {
    if (checking.value) return

    checking.value = true

    try {
        if (route.path.startsWith('/monitoring/')) {
            const id = String(route.params.id)

            await $fetch(`/api/endpoints/${id}/check`, {
                method: 'POST'
            })
        } else {
            await $fetch('/api/check', {
                method: 'POST'
            })
        }

        await refreshNuxtData([
            endpointsKey.value,
            ...logKeys.value
        ])
    } catch (error) {
        if (await redirectIfSignedOut(error)) return

        toast.add({
            title: route.path.startsWith('/monitoring/')
                ? 'Failed to check endpoint'
                : 'Failed to check endpoints',
            description: getServerMessage(error),
            color: 'error'
        })
    } finally {
        checking.value = false
    }
}
</script>