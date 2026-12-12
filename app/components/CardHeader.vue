<template>
    <div class="flex flex-wrap items-center justify-between gap-4 mb-4">
        <div class="flex items-center gap-3">
            <UIcon
                :name="icon"
                class="size-6 shrink-0 text-primary"
            />

            <div>
                <h2 class="text-lg font-semibold">
                    {{ title }}
                </h2>

                <p v-if="description" class="text-sm text-muted">
                    {{ description }}
                </p>
            </div>
        </div>

        <slot name="actions">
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
        </slot>
    </div>
</template>

<script setup lang="ts">
defineProps<{
    title: string
    icon: string
    description?: string
    to?: string
    actionLabel?: string
}>()
</script>