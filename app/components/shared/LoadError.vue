<template>
    <div class="flex flex-wrap items-center gap-3 text-sm" role="alert">
        {{ text }}

        <UButton
            label="Retry"
            icon="i-lucide-refresh-ccw"
            color="neutral"
            variant="outline"
            size="sm"
            class="cursor-pointer"
            :loading="loading"
            @click="emit('retry')"
        />
    </div>
</template>

<script setup lang="ts">
defineProps<{
    text: string
    loading?: boolean
}>()

const emit = defineEmits<{
    retry: []
}>()
</script>
