<template>
    <UCard class="shrink-0">
        <div class="flex items-center justify-between gap-3">
            <div class="flex items-center gap-3">
                <span class="size-2 rounded-full bg-green-500" />

                <span class="text-sm font-medium">
                    Monitoring active
                </span>

                <span class="text-sm text-muted">
                    {{ total }} endpoints · {{ online }} online · {{ offline }} offline
                </span>
            </div>

            <span class="text-sm text-muted">
                Last check: {{ lastCheck
                    ? new Date(lastCheck).toLocaleTimeString('en-GB')
                    : '—'
                }}
            </span>
        </div>
    </UCard>
</template>

<script setup lang="ts">
defineProps<{
    total: number
    offline: number
    online: number
    lastCheck: number | null
}>()
</script>