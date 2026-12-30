<template>
    <div class="flex flex-col gap-2">
        <div class="flex items-center justify-between">
            <span class="text-sm text-muted">
                24-hour uptime
            </span>

            <span class="text-sm font-semibold">
                {{ uptimeLabel }}
            </span>
        </div>

        <div
            class="flex items-center gap-1 w-full"
            role="img"
            :aria-label="summary"
        >
            <div
                v-for="(block, index) in blocks"
                :key="index"
                class="flex-1 min-w-0 h-5 rounded-sm"
                :class="{
                    'bg-green-500': block === 'online',
                    'bg-red-500': block === 'offline',
                    'bg-elevated': block === 'unknown'
                }"
            />
        </div>

        <div class="flex items-center justify-between text-xs text-muted">
            <span>24h ago</span>
            <span>Now</span>
        </div>
    </div>
</template>

<script setup lang="ts">
const props = defineProps<{
    uptime: { online: number, total: number }
    blocks: ('online' | 'offline' | 'unknown')[]
}>()

const uptimeLabel = computed(() => {
    const { online, total } = props.uptime

    if (!total) return '—'

    return `${(online / total * 100).toFixed(2)}%`
})

const summary = computed(() => {
    const count = (type: typeof props.blocks[number]) =>
        props.blocks.filter(block => block === type).length

    return `Last ${props.blocks.length} hours: ${count('online')} operational, ${count('offline')} with downtime, ${count('unknown')} without data`
})
</script>