<template>
    <section class="rounded-xl border border-zinc-800 bg-zinc-900 p-5">
        <div class="flex items-center justify-between gap-4">
            <div>
                <h2 class="font-semibold text-zinc-100">
                    Uptime History
                </h2>

                <p class="mt-1 text-sm text-zinc-400">
                    Endpoint availability over time.
                </p>
            </div>

            <select
                v-model="selectedRange"
                class="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-200 outline-none"
            >
                <option
                    v-for="item in ranges"
                    :key="item.hours"
                    :value="item.hours"
                >   
                    {{ item.label }}
                </option>
            </select>
        </div>

        <div class="mt-5 flex items-baseline gap-2">
            <span
                class="text-2xl font-semibold"
                :class="uptime === null
                    ? 'text-zinc-400'
                    : 'text-green-500'"
            >
                {{ uptime === null ? '—' : `${uptime}%` }}
            </span>

            <span class="text-xs text-zinc-400">
                Overall uptime
            </span>
        </div>

        <div class="mt-4 flex gap-0.5 sm:gap-1">
            <div
                v-for="(block, index) in blocks"
                :key="index"
                :title="getTooltip(block)"
                :class="getBlockColor(block)"
                class="h-7 min-w-0 flex-1 cursor-pointer rounded-sm transition-opacity hover:opacity-60"
            />
        </div>

        <div class="mt-2 flex justify-between text-xs text-zinc-500">
            <span>
                {{ selectedRange === 24
                    ? '24 hours ago'
                    : `${selectedRange / 24} days ago` }}
            </span>

            <span>Now</span>
        </div>

        <div class="mt-4 flex flex-wrap gap-4 border-t border-zinc-800 pt-4">
            <div class="flex items-center gap-2">
                <span class="size-2 rounded-sm bg-green-500" />
                <span class="text-xs text-zinc-400">Operational</span>
            </div>

            <div class="flex items-center gap-2">
                <span class="size-2 rounded-sm bg-zinc-700 "/>
                <span class="text-xs text-zinc-400">No data</span>
            </div>
        </div>
    </section>
</template>

<script setup lang="ts">
type EndpointCheck = {
    responseTime: number | null
    status: 'online' | 'offline'
    lastCheck: number
}

type UptimeBlock = {
    start: number
    end: number
    online: number
    offline: number
}


const props = defineProps<{
    checks: EndpointCheck[]
}>()

const ranges = [
    { label: 'Last 24 hours', hours: 24, blocks: 24 },
    { label: 'Last 7 days', hours: 168, blocks: 84 },
    { label: 'Last 30 days', hours: 720, blocks: 60 }
]

const selectedRange = ref(168)

const range = computed(() => 
    ranges.find(item => item.hours === selectedRange.value) ?? ranges[1]!
)

const endTime = computed(() => 
    props.checks.reduce(
        (latest, check) => Math.max(latest, check.lastCheck),
        Date.now()
    )
)

const startTime = computed(() => 
    endTime.value - range.value.hours * 60 * 60 * 1000
)

const filteredChecks = computed(() => 
    props.checks.filter(check => 
        check.lastCheck >= startTime.value &&
        check.lastCheck <= endTime.value
    )
)

const uptime = computed(() => {
    const checks = filteredChecks.value

    if (!checks.length) return null

    const online = checks.filter(check => check.status === 'online').length

    return (online / checks.length * 100).toFixed(2)
})

const blocks = computed<UptimeBlock[]>(() => {
    const count = range.value.blocks
    const duration = (endTime.value - startTime.value) / count

    const result: UptimeBlock[] = Array.from({ length: count }, (_, i) => ({
        start: startTime.value + i * duration,
        end: startTime.value + (i + 1) * duration,
        online: 0,
        offline: 0
    }))

    for (const check of filteredChecks.value) {
        const index = Math.min(
            Math.floor((check.lastCheck - startTime.value) / duration),
            count - 1
        )

        const block = result[index]

        if (!block) continue

        if (check.status === 'online') {
            block.online++
        } else {
            block.offline++
        }
    }

    return result
})

const getBlockColor = (block: UptimeBlock) => {
    if (block.offline > 0) return 'bg-red-500'
    if (block.online > 0) return 'bg-green-500'

    return 'bg-zinc-700'
}

const formatDate = (timestamp: number) => 
    new Date(timestamp).toLocaleString('en-GB', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
    })

const getTooltip = (block: {
    start: number
    end: number
    online: number
    offline: number
}) => {
    const total = block.online + block.offline

    const percentage = total
        ? `${(block.online / total * 100).toFixed(2)}%`
        : 'No data'

    return [
        `${formatDate(block.start)} - ${formatDate(block.end)}`,
        `Uptime: ${percentage}`,
        `Checks: ${total}`,
        `Successful: ${block.online}`,,
        `Failed: ${block.offline}`
    ].join('\n')
}
</script>