<template>
    <div class="flex items-center justify-between">
        <div>
            <h1 class="text-3xl font-semibold tracking-tight">
                {{ currentPage.title }}
            </h1>

            <p class="mt-1 text-sm text-muted">
                {{ currentPage.description }}
            </p>
        </div>

        <div
            v-if="route.path === '/dashboard'"
            class="flex items-center gap-3"
        >
            <UInput
                icon="i-lucide-search"
                placeholder="Search endpoints..."
                size="lg"
                class="w-64"
            />

            <UButton
                icon="i-lucide-refresh-ccw"
                color="neutral"
                variant="outline"
                size="lg"
                square
                class="cursor-pointer"
                aria-label="Refresh"
                @click="checkNow"
                :loading="pending"
            />

            <UButton
                icon="i-heroicons-play-solid"
                label="Check now"
                size="lg"
                class="bg-red-500 hover:bg-red-600 text-white cursor-pointer"
                @click="checkNow"
                :loading="pending"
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
                @click="checkNow"
                :loading="pending"
            />

            <UButton
                icon="i-heroicons-play-solid"
                label="Check now"
                size="lg"
                class="bg-red-500 hover:bg-red-600 text-white cursor-pointer"
                @click="checkNow"
                :loading="pending"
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
                @click="checkNow"
                :loading="pending"
            />

            <AddEndpointModal v-if="route.path === '/endpoints'" />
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
}

const currentPage = computed(() => {
    if (route.path.startsWith('/monitoring/')) {
        return {
            title: 'Endpoint Details',
            description: 'View endpoint availability and performance.'
        }
    }

    return pages[route.path] ?? {
        title: 'API Monitor',
        description: ''
    }
})

const pending = ref(false)

async function checkNow() {
    pending.value = true

    try {
        await refreshNuxtData('endpoints')
    } finally {
        pending.value = false
    }
}
</script>