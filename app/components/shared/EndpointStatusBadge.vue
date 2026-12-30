<template>
    <UBadge
        :color="display.color"
        variant="soft"
        class="shrink-0 gap-1"
    >
        <span class="size-1.5 rounded-full bg-current" />
        {{ display.label }}
    </UBadge>
</template>

<script setup lang="ts">
const props = defineProps<{
    status: DisplayStatus
}>()

const displays = {
    ONLINE: { label: 'Online', color: 'success' },
    OFFLINE: { label: 'Offline', color: 'error' },
    PENDING: { label: 'Pending', color: 'warning' },
    PAUSED: { label: 'Paused', color: 'neutral' }
} as const

const display = computed(() => displays[props.status])
</script>
