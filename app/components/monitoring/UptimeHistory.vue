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
                    'bg-elevated': block === 'unkown'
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
    url: string
}>()

const { getUptime, getUptimeBlocks } = useEndpointUptime()

const blocks = computed(() => getUptimeBlocks(props.url))

const uptime = computed(() => {
    const value = getUptime(props.url)

    return value === null ? '—' : `${value.toFixed(2)}%`
})
</script>