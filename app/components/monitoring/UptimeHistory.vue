<template>
    <div class="flex flex-col gap-2">
        <div class="flex items-center justify-between">
            <span class="text-sm text-muted">
                24-hour uptime
            </span>

            <span class="text-sm font-semibold">
                {{ uptime }}
            </span>
        </div>

        <div class="flex items-center gap-1 w-full">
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
type CheckLog = {
    status: 'ONLINE' | 'OFFLINE' | 'PENDING'
    checkedAt: string
}

const props = defineProps<{
    logs: CheckLog[]
}>()

const { now } = useCountdown()

const hour = 60 * 60 * 1000

const recentLogs = computed(() => {
    const cutoff = now.value - 24 * hour

    return props.logs.filter(log => {
        const timestamp = new Date(log.checkedAt).getTime()

        return timestamp >= cutoff
            && timestamp <= now.value
            && log.status !== 'PENDING'
    })
})

const uptime = computed(() => {
    if (!recentLogs.value.length) return '—'

    const successful = recentLogs.value.filter(
        log => log.status === 'ONLINE'
    ).length

    const percentage = successful / recentLogs.value.length * 100

    return `${percentage.toFixed(2)}%`
})

const blocks = computed(() => {
    const start = now.value - 24 * hour

    return Array.from({ length: 24 }, (_, index) => {
        const from = start + index * hour
        const to = from + hour

        const checks = recentLogs.value.filter(log => {
            const timestamp = new Date(log.checkedAt).getTime()

            return timestamp >= from && timestamp < to
        })

        if (!checks.length) return 'unknown'

        if (checks.some(log => log.status === 'OFFLINE')) {
            return 'offline'
        }

        return 'online'
    })
})
</script>