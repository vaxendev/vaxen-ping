<template>
    <p v-if="!endpoints.length" class="py-6 text-center text-sm text-muted">
        No checks yet
    </p>

    <div v-else class="space-y-4">
        <div
            v-for="item in recentActivity"
            :key="item.id"
            class="flex items-center gap-3"
        >
            <div class="flex size-9 shrink-0 items-center justify-center rounded-full bg-elevated">
                <UIcon
                    :name="item.status === 'ONLINE'
                        ? 'i-lucide-circle-check'
                        : 'i-lucide-circle-x'"
                    :class="item.status === 'ONLINE'
                        ? 'text-green-500'
                        : 'text-red-500'"
                    class="size-5"
                />
            </div>

            <div class="flex-1 min-w-0">
                <p class="text-sm font-medium truncate" :title="item.name">
                    {{ item.name }}
                </p>

                <p class="text-xs text-muted truncate" :title="item.url">
                    {{ item.url }}
                </p>
            </div>

            <div class="shrink-0 text-right text-xs text-muted">
                <p>
                    {{ item.status === 'ONLINE'
                        ? `Online (${item.statusCode})`
                        : 'Offline'
                    }}
                </p>

                <p class="tabular-nums">
                    {{ new Date(item.lastCheck).toLocaleTimeString('en-GB') }}
                </p>
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">
type Endpoint = {
    id: string
    name: string
    url: string
    statusCode: number | null
    status: 'ONLINE' | 'OFFLINE' | 'PENDING'
    lastCheck: number
}

const props = defineProps<{
    endpoints: Endpoint[]
}>()

const recentActivity = computed(() => {
    return [...props.endpoints]
        .sort((a, b) => b.lastCheck - a.lastCheck)
        .slice(0, 5 )
})
</script>