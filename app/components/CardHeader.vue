<script setup lang="ts">
defineProps<{
    title: string
    icon: string
    to?: string
    actionLabel?: string
}>()
</script>

<template>
    <div class="flex items-center justify-between mb-4">
        <div class="flex items-center gap-3">
            <UIcon
                :name="icon"
                class="size-5 text-primary"
            />

            <h2 class="text-lg font-semibold">
                {{ title }}
            </h2>
        </div>

        <UButton
            v-if="to"
            :label="actionLabel ?? 'View all'"
            :to="to"
            trailing-icon="i-lucide-arrow-right"
            color="neutral"
            variant="ghost"
            size="sm"
            class="cursor-pointer text-muted"
        />
    </div>
</template>