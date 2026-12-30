<template>
    <div class="w-full max-w-[900px]">
        <LoadError
            v-if="error"
            text="Could not load your settings."
            :loading="status === 'pending'"
            @retry="refresh()"
        />

        <div v-else-if="!saved" class="flex flex-col gap-6" aria-busy="true">
            <USkeleton class="h-72 w-full" />
            <USkeleton class="h-96 w-full" />
            <USkeleton class="h-72 w-full" />
        </div>

        <form v-else novalidate @submit.prevent="save">
            <div class="flex flex-col gap-6">
                <GeneralSettings v-model="form" :errors="errors" />

                <WebhookSettings v-model="form" :errors="errors" />

                <DataSettings v-model="form" :errors="errors" />
            </div>

            <div class="mt-4 flex flex-wrap items-center justify-end gap-3">
                <UButton
                    label="Reset Defaults"
                    icon="i-lucide-rotate-ccw"
                    color="neutral"
                    variant="outline"
                    class="cursor-pointer px-4 py-2.5"
                    size="lg"
                    :disabled="saving"
                    @click="resetDefaults"
                />

                <UButton
                    type="submit"
                    label="Save Changes"
                    icon="i-lucide-save"
                    color="primary"
                    class="cursor-pointer px-4 py-2.5 text-white"
                    size="lg"
                    :loading="saving"
                    :disabled="!isDirty || !isValid"
                />
            </div>
        </form>
    </div>
</template>

<script setup lang="ts">
definePageMeta({
    middleware: 'auth'
})

const {
    form,
    saved,
    status,
    error,
    refresh,
    errors,
    isDirty,
    isValid,
    saving,
    save,
    resetDefaults
} = useSettings()
</script>
