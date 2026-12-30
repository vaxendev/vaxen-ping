<template>
    <UModal
        v-model:open="open"
        title="Delete Endpoint"
        description="This action cannot be undone."
    >
        <template #body>
            <div class="flex flex-col gap-4">
                <div class="flex items-start gap-3">
                    <div class="flex shrink-0 items-center justify-center size-12 rounded-lg bg-red-500/10">
                        <UIcon
                            name="i-lucide-trash-2"
                            class="size-6 text-red-400"
                        />
                    </div>

                    <div class="flex flex-col gap-1">
                        <p class="font-medium">
                            Are you sure you want to delete this endpoint?
                        </p>

                        <p class="text-sm text-muted">
                            This will permanently delete the endpoint
                            and all associated check history.
                        </p>
                    </div>
                </div>

                <div class="flex items-center gap-3 rounded-lg bg-elevated p-3">
                    <UIcon
                        name="i-lucide-globe"
                        class="size-5 shrink-0 text-muted"
                    />

                    <div class="min-w-0">
                        <p class="truncate text-sm font-medium">
                            {{ endpoint?.name }}
                        </p>

                        <p class="truncate text-xs text-muted">
                            {{ endpoint?.url }}
                        </p>
                    </div>
                </div>
            </div>
        </template>

        <template #footer>
            <div class="flex w-full justify-end gap-3">
                <UButton
                    label="Cancel"
                    color="neutral"
                    variant="outline"
                    class="cursor-pointer"
                    :disabled="loading"
                    @click="open = false"
                />

                <UButton
                    label="Delete Endpoint"
                    icon="i-lucide-trash-2"
                    color="error"
                    class="cursor-pointer text-white"
                    :ui="{ leadingIcon: 'text-white' }"
                    :loading="loading"
                    :disabled="!endpoint"
                    @click="handleDelete"
                />
            </div>
        </template>
    </UModal>
</template>

<script setup lang="ts">
const open = defineModel<boolean>('open', {
    default: false
})

const props = defineProps<{
    endpoint: {
        id: string
        name: string
        url: string
    } | null
}>()

const { deleteEndpoint } = useEndpointActions()

const loading = ref(false)

const handleDelete = async () => {
    if (!props.endpoint || loading.value) return

    loading.value = true

    try {
        const success = await deleteEndpoint(props.endpoint.id)

        if (success) {
            open.value = false
        }
    } finally {
        loading.value = false
    }
}
</script>
