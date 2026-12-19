<template>
    <div class="flex w-full max-w-[900px] flex-col">
        <div class="flex w-full flex-col gap-6">
            <GeneralSettings />
    
            <WebhookSettings />
    
            <DataSettings />
        </div>

        <div class="mt-4 flex items-center justify-end gap-3">
            <UButton
                label="Reset Defaults"
                icon="i-lucide-rotate-ccw"
                color="neutral"
                variant="outline"
                class="cursor-pointer px-4 py-2.5"
                size="lg"
            />

            <UButton
                label="Save Changes"
                icon="i-lucide-save"
                color="primary"
                class="cursor-pointer px-4 py-2.5 text-white"
                size="lg"
            />
        </div>
    </div>
</template>

<script setup lang="ts">
definePageMeta({
    middleware: 'auth'
})
</script>