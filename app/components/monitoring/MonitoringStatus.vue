<template>
    <UCard class="shrink-0">
        <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-sm">
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1" data-allow-mismatch>
                <span class="flex items-center gap-3 font-medium" role="status">
                    <span :class="['size-2 rounded-full', display.color]" data-allow-mismatch="class" />
                    {{ display.label }}
                </span>

                <span v-if="state !== 'empty'" class="text-muted">
                    {{ total }} {{ total === 1 ? 'endpoint' : 'endpoints' }}, {{ online }} online, {{ offline }} offline
                </span>
            </div>

            <span v-if="lastCheck" class="text-muted">
                Last check: {{ new Date(lastCheck).toLocaleTimeString('en-GB') }}
            </span>
        </div>
    </UCard>
</template>

<script setup lang="ts">
const props = defineProps<{
    state: ReturnType<typeof getMonitoringState>
    total: number
    offline: number
    online: number
    lastCheck: number | null
}>()

const displays = {
    unreachable: { label: 'Cannot reach the server', color: 'bg-warning' },
    empty: { label: 'No endpoints', color: 'bg-accented' },
    paused: { label: 'All endpoints paused', color: 'bg-accented' },
    delayed: { label: 'Checks are delayed', color: 'bg-warning' },
    active: { label: 'Monitoring active', color: 'bg-success' }
}

const display = computed(() => displays[props.state])
</script>
