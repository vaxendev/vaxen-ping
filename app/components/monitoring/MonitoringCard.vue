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
                <h2 class="text-sm font-semibold truncate" :title="name">
                    {{ name }}
                </h2>

                <p class="text-xs text-muted truncate" :title="url">
                    {{ url }}
                </p>
            </div>

            <EndpointStatusBadge :status="displayStatus" />

            <UDropdownMenu
                :items="getMenuItems(props, {
                    onEdit: () => emit('edit'),
                    onDelete: () => emit('delete')
                })"
                :content="{ align: 'end' }"
                :ui="{ content: 'w-44' }"
            >
                <UButton
                    icon="i-lucide-ellipsis-vertical"
                    color="neutral"
                    variant="ghost"
                    :aria-label="`Actions for ${name}`"
                    class="cursor-pointer"
                />
            </UDropdownMenu>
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
                        {{ emptyChartLabel }}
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

                <span data-allow-mismatch="text">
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
    name: string
    url: string
    status: 'ONLINE' | 'OFFLINE' | 'PENDING'
    responseTime: number | null
    history: number[]
    nextCheckIn: number
    isPaused: boolean
    uptime: { online: number, total: number }
    blocks: ('online' | 'offline' | 'unknown')[]
}>()

const emit = defineEmits<{
    edit: []
    delete: []
}>()

const { getMenuItems } = useEndpointActions()

const displayStatus = computed(() => getDisplayStatus(props))

const emptyChartLabel = computed(() => {
    if (displayStatus.value === 'PAUSED') return 'Not checked while paused'
    if (displayStatus.value === 'PENDING') return 'Waiting for check'

    return 'No response'
})

const countdownLabel = computed(() => {
    if (props.isPaused) return 'Paused'

    if (props.nextCheckIn === 0) return 'Waiting for check...'

    return `Next check in ${props.nextCheckIn}s`
})
</script>