<template>
    <div class="flex flex-col items-center justify-center gap-3 px-4 py-12 text-center">
        <p class="text-sm text-muted">
            {{ text }}
        </p>

        <slot />
    </div>
</template>

<script setup lang="ts">
defineProps<{
    text: string
}>()
</script>
