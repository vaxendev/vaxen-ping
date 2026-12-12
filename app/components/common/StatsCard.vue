<template>
    <UCard>
        <div class="flex items-center justify-between">
            <span class="text-sm text-muted">
                {{ title }}
            </span>

            <UIcon
                :name="icon"
                :class="iconColor ?? 'text-muted'"
                class="size-5"
            />
        </div>

        <p class="mt-3 text-3xl font-semibold">
            {{ value }}
        </p>
    </UCard>
</template>

<script setup lang="ts">
defineProps<{
    title: string
    value: string | number
    icon: string
    iconColor?: string
}>()
</script>