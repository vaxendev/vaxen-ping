<template>
    <section class="rounded-lg bg-default p-4 ring ring-default sm:p-6">
        <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
                <h2 class="font-semibold text-highlighted">
                    Uptime History
                </h2>

                <p class="mt-1 text-sm text-muted">
                    Endpoint availability over time.
                </p>
            </div>

            <USelect
                v-model="selectedRange"
                :items="ranges"
                value-key="hours"
                aria-label="Uptime range"
                class="w-40"
            />
        </div>

        <div class="mt-5 flex items-baseline gap-2">
            <span class="text-2xl font-semibold">
                {{ uptime === null ? '—' : `${uptime}%` }}
            </span>

            <span class="text-xs text-muted">
                Overall uptime
            </span>
        </div>

        <p id="uptime-summary" class="sr-only">
            {{ summary }}
        </p>

        <div
            ref="bar"
            class="mt-4 flex gap-px rounded-sm outline-offset-4 outline-inverted focus-visible:outline-2 sm:gap-1"
            tabindex="0"
            role="slider"
            aria-label="Uptime by period"
            aria-describedby="uptime-summary"
            aria-valuemin="1"
            :aria-valuemax="blocks.length"
            :aria-valuenow="position + 1"
            :aria-valuetext="positionText"
            @focus="onFocus"
            @blur="openIndex = null"
            @keydown="onKeydown"
        >
            <UTooltip
                v-for="(block, index) in blocks"
                :key="index"
                :open="openIndex === index"
                :delay-duration="0"
                :content="{ side: 'top', sideOffset: 10 }"
                :ui="{
                    content: 'h-auto p-3 rounded-lg bg-default ring-1 ring-default shadow-xl'
                }"
                arrow
                @update:open="open => onOpenChange(index, open)"
            >
                <div
                    :class="getBlockColor(block)"
                    class="h-7 min-w-0 flex-1 data-active:opacity-70 rounded-xs transition-opacity sm:rounded-sm"
                    :data-active="openIndex === index || undefined"
                    @click="show(index)"
                />

                <template #content>
                    <div class="flex min-w-56 flex-col gap-3">
                        <div class="flex items-center gap-2">
                            <span
                                :class="getBlockColor(block)"
                                class="size-2 rounded-full"
                            />

                            <span class="text-sm font-medium">
                                {{ getBlockStatus(block) }}
                            </span>
                        </div>

                        <p class="text-xs text-muted">
                            {{ formatDate(block.start) }}
                            -
                            {{ formatDate(block.end) }}
                        </p>

                        <div class="flex flex-col gap-2 border-t border-default pt-3">
                            <div class="flex items-center justify-between">
                                <span class="text-muted">Uptime</span>
                                <span class="font-medium">
                                    {{ getBlockUptime(block) }}
                                </span>
                            </div>

                            <div class="flex items-center justify-between">
                                <span class="text-muted">Total checks</span>
                                <span>
                                    {{ block.online + block.offline }}
                                </span>
                            </div>

                            <div class="flex items-center justify-between">
                                <span class="text-muted">Successful</span>
                                <span class="text-green-500">
                                    {{ block.online }}
                                </span>
                            </div>

                            <div class="flex items-center justify-between">
                                <span class="text-muted">Failed</span>
                                <span class="text-red-500">
                                    {{ block.offline }}
                                </span>
                            </div>
                        </div>
                    </div>
                </template>
            </UTooltip>
        </div>

        <div class="mt-2 flex justify-between text-xs text-muted">
            <span>
                {{ selectedRange === 24
                    ? '24 hours ago'
                    : `${selectedRange / 24} days ago` }}
            </span>

            <span>Now</span>
        </div>

        <div class="mt-4 flex flex-wrap gap-4 border-t border-default pt-4">
            <div class="flex items-center gap-2">
                <span class="size-2 rounded-sm bg-green-500" />
                <span class="text-xs text-muted">Operational</span>
            </div>

            <div class="flex items-center gap-2">
                <span class="size-2 rounded-sm bg-red-500" />
                <span class="text-xs text-muted">Downtime</span>
            </div>

            <div class="flex items-center gap-2">
                <span class="size-2 rounded-sm bg-accented" />
                <span class="text-xs text-muted">No data</span>
            </div>
        </div>
    </section>
</template>

<script setup lang="ts">
import type { UptimeBlock, UptimeRange } from '~~/server/utils/logAggregates'

const props = defineProps<{
    history: UptimeRange[]
}>()

const ranges = [
    { label: 'Last 24 hours', hours: 24, blocks: 24 },
    { label: 'Last 7 days', hours: 168, blocks: 84 },
    { label: 'Last 30 days', hours: 720, blocks: 60 }
]

const selectedRange = ref(168)

const current = computed(() =>
    props.history.find(item => item.hours === selectedRange.value)
)

const uptime = computed(() => {
    if (!current.value?.total) return null

    return (current.value.online / current.value.total * 100).toFixed(2)
})

const blocks = computed<UptimeBlock[]>(() => {
    if (current.value) return current.value.blocks

    // Keeps the bar visible until the data arrives
    const count = ranges.find(item => item.hours === selectedRange.value)?.blocks ?? 0
    const duration = selectedRange.value * 60 * 60 * 1000 / count
    const start = Date.now() - count * duration

    return Array.from({ length: count }, (_, index) => ({
        start: start + index * duration,
        end: start + (index + 1) * duration,
        online: 0,
        offline: 0
    }))
})

const summary = computed(() => {
    const count = (status: string) =>
        blocks.value.filter(block => getBlockStatus(block) === status).length

    return `${blocks.value.length} periods: ${count('Operational')} operational, ${count('Downtime')} with downtime, ${count('No data')} without data`
})

const bar = useTemplateRef('bar')
const openIndex = ref<number | null>(null)
const lastIndex = ref<number | null>(null)

const position = computed(() => Math.min(lastIndex.value ?? Infinity, blocks.value.length - 1))

const positionText = computed(() => {
    const block = blocks.value[position.value]

    if (!block) return undefined

    const period = `${getBlockStatus(block)}, ${formatDate(block.start)} to ${formatDate(block.end)}`
    const total = block.online + block.offline

    return total ? `${period}, ${getBlockUptime(block)} uptime, ${block.offline} of ${total} checks failed` : period
})

watch(selectedRange, () => {
    openIndex.value = null
    lastIndex.value = null
})

const show = (index: number) => {
    openIndex.value = index
    lastIndex.value = index
}

const onOpenChange = (index: number, open: boolean) => {
    if (open) show(index)
    else if (openIndex.value === index) openIndex.value = null
}

// A click also focuses the bar, and then opens the period under the pointer
const onFocus = () => {
    if (bar.value?.matches(':focus-visible')) show(position.value)
}

const onKeydown = (event: KeyboardEvent) => {
    const last = blocks.value.length - 1
    const targets: Record<string, number> = {
        ArrowLeft: position.value - 1,
        ArrowDown: position.value - 1,
        ArrowRight: position.value + 1,
        ArrowUp: position.value + 1,
        Home: 0,
        End: last
    }
    const target = targets[event.key]

    if (target === undefined) return

    event.preventDefault()
    show(Math.min(Math.max(target, 0), last))
}

const getBlockColor = (block: UptimeBlock) => {
    if (block.offline > 0) return 'bg-red-500'
    if (block.online > 0) return 'bg-green-500'

    return 'bg-accented'
}

const formatDate = (timestamp: number) => 
    new Date(timestamp).toLocaleString('en-GB', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
    })

const getBlockUptime = (block: UptimeBlock) => {
    const total = block.online + block.offline

    if (!total) return '—'

    return `${(block.online / total * 100).toFixed(2)}%`
}

const getBlockStatus = (block: UptimeBlock) => {
    if (block.offline > 0) return 'Downtime'
    if (block.online > 0) return 'Operational'

    return 'No data'
}
</script>