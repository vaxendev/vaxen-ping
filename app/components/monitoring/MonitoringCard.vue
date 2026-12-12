<template>
    <UCard>
        <div class="flex items-center gap-3">
            <div class="flex items-center justify-center size-10 rounded-lg bg-elevated">
                <UIcon name="i-lucide-globe" class="size-5 text-muted" />
            </div>

            <div class="flex-1 min-w-0">
                <h3 class="text-sm font-semibold truncate">
                    {{ hostname }}
                </h3>

                <p class="text-xs text-muted truncate">
                    {{ url }}
                </p>
            </div>

            <UBadge
                :color="status === 'online' ? 'success' : 'error'"
                variant="soft"
                class="capitalize gap-1"
            >
                <span class="size-1.5 rounded-full bg-current" />
                {{ status }}
            </UBadge>

            <UButton
                icon="i-lucide-ellipsis-vertical"
                color="neutral"
                variant="ghost"
                aria-label="Endpoint actions"
                class="cursor-pointer"
            />
        </div>

        <USeparator class="my-4" />

        <div class="flex items-center justify-between gap-4">
            <div class="flex flex-col gap-1">
                <span class="text-sm text-muted">
                    Response Time
                </span>
    
                <p class="text-2xl font-semibold">
                    {{ responseTime !== null ? `${responseTime} ms` : '-' }}
                </p>
            </div>

            <div class="w-1/2">
                <ResponseTimeSparkline
                    v-if="status === 'online'"
                    :history="history"
                />

                <div v-else class="flex items-center justify-center h-16">
                    <span class="text-xs text-muted">No response</span>
                </div>
            </div>
        </div>

        <USeparator class="my-4" />

        <UptimeHistory :url="url" />

        <USeparator class="my-4" />

        <div class="flex items-center justify-between gap-3">
            <div class="flex items-center gap-2 text-xs text-muted">
                <UIcon name="i-lucide-clock" class="size-4" />

                <span>
                    {{ checking ? 'Checking...' : `Next check in ${nextCheckIn}s` }}
                </span>
            </div>

            <UButton
                label="View details"
                trailing-icon="i-lucide-arrow-right"
                color="neutral"
                variant="ghost"
                size="sm"
                class="cursor-pointer"
                :to="`/monitoring/${hostname}`"
            />
        </div>
    </UCard>
</template>

<script setup lang="ts">
import ResponseTimeSparkline from './ResponseTimeSparkline.vue';

const props = defineProps<{
    url: string
    status: 'online' | 'offline'
    responseTime: number | null
    history: number[]
    nextCheckIn: number
    checking: boolean
}>()

const hostname = computed(() => {
    return new URL(props.url).hostname
})
</script>