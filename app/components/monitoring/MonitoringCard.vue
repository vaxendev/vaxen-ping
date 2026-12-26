<template>
    <UCard
        class="flex min-w-0 flex-col"
        :ui="{ body: 'flex flex-1 flex-col justify-between gap-2 p-3' }"
    >
        <div class="flex items-center gap-3">
            <div class="flex shrink-0 items-center justify-center size-8 rounded-lg bg-elevated">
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
                :color="statusColor"
                variant="soft"
                class="gap-1"
            >
                <span class="size-1.5 rounded-full bg-current" />
                {{ statusLabel }}
            </UBadge>

            <UButton
                icon="i-lucide-ellipsis-vertical"
                color="neutral"
                variant="ghost"
                aria-label="Endpoint actions"
                class="cursor-pointer"
            />
        </div>

        <USeparator />

        <div class="flex items-center justify-between gap-3">
            <div class="flex flex-col gap-1">
                <span class="text-sm text-muted">
                    Response Time
                </span>

                <p class="text-2xl font-semibold">
                    {{ responseTime !== null ? `${responseTime} ms` : '—' }}
                </p>
            </div>

            <div class="h-12 w-1/2">
                <ResponseTimeSparkline
                    v-if="status === 'ONLINE'"
                    :history="history"
                    class="h-full"
                />

                <div v-else class="flex h-full items-center justify-center">
                    <span class="text-xs text-muted">
                        {{ status === 'PENDING' ? 'Waiting for check' : 'No response' }}
                    </span>
                </div>
            </div>
        </div>

        <USeparator />

        <UptimeHistory
            :uptime="uptime"
            :blocks="blocks"
        />

        <USeparator />

        <div class="flex items-center justify-between gap-3">
            <div class="flex items-center gap-2 text-xs text-muted">
                <UIcon name="i-lucide-clock" class="size-4" />

                <span>
                    {{ countdownLabel }}
                </span>
            </div>

            <UButton
                label="View details"
                trailing-icon="i-lucide-arrow-right"
                color="neutral"
                variant="ghost"
                size="sm"
                class="cursor-pointer"
                :to="`/monitoring/${id}`"
            />
        </div>
    </UCard>
</template>

<script setup lang="ts">
import ResponseTimeSparkline from './ResponseTimeSparkline.vue'

const props = defineProps<{
    id: string
    url: string
    status: 'ONLINE' | 'OFFLINE' | 'PENDING'
    responseTime: number | null
    history: number[]
    nextCheckIn: number
    isPaused: boolean
    uptime: { online: number, total: number }
    blocks: ('online' | 'offline' | 'unknown')[]
}>()

const hostname = computed(() => {
    return new URL(props.url).hostname
})

const statusColor = computed(() => {
    if (props.status === 'ONLINE') return 'success'
    if (props.status === 'OFFLINE') return 'error'

    return 'warning'
})

const statusLabel = computed(() => {
    if (props.status === 'ONLINE') return 'Online'
    if (props.status === 'OFFLINE') return 'Offline'

    return 'Pending'
})

const countdownLabel = computed(() => {
    if (props.isPaused) return 'Paused'

    if (props.nextCheckIn === 0) return 'Waiting for check...'

    return `Next check in ${props.nextCheckIn}s`
})
</script>