<template>
    <UModal
        v-model:open="open"
        title="Add Endpoint"
        description="Configure a new endpoint to monitor."
        :ui="{
            content: 'max-w-lg',
            header: 'p-4 sm:p-4 min-h-0',
            wrapper: 'relative pl-13',
            body: 'p-4 sm:p-4',
            footer: 'p-4 sm:p-4',
            title: 'text-lg font-semibold',
            description: 'text-sm text-muted',
            close: 'top-4 end-4'
        }"
    >
        <UButton
            icon="i-lucide-plus"
            :label="isLimitReached ? 'Limit reached' : 'Add Endpoint'"
            size="lg"
            class="bg-red-500 hover:bg-red-600 text-white cursor-pointer gap-1.5"
            :disabled="!canAdd"
        />

        <template #title>
            <span class="absolute left-0 top-1/2 -translate-y-1/2 flex items-center justify-center size-10 rounded-lg bg-red-400/10">
                <UIcon
                    name="i-lucide-globe"
                    class="size-5 text-red-400"
                />
            </span>

            Add Endpoint
        </template>

        <template #body>
            <EndpointForm
                :id="formId"
                v-model="form"
                :url-error="urlError"
                @submit.prevent="handleAdd"
            />
        </template>

        <template #footer>
            <div class="flex justify-end gap-3 w-full">
                <UButton
                    label="Cancel"
                    color="neutral"
                    variant="outline"
                    @click="open = false"
                />

                <UButton
                    icon="i-lucide-plus"
                    label="Add Endpoint"
                    size="lg"
                    class="bg-red-500 hover:bg-red-600 text-white cursor-pointer gap-1.5"
                    :loading="loading"
                    :disabled="!form.name.trim() || !form.url.trim() || !canAdd"
                    type="submit"
                    :form="formId"
                />
            </div>
        </template>
    </UModal>
</template>

<script setup lang="ts">
const open = ref(false)
const loading = ref(false)
const urlError = ref<string>()
const form = ref(createEndpointForm())
const formId = useId()

const { addEndpoint } = useEndpointActions()

const { isLimitReached, canAdd } = useEndpoints()

watch(() => form.value.url, () => {
    urlError.value = undefined
})

const handleAdd = async () => {
    const { enabled, ...values } = form.value

    if (!values.name.trim() || !values.url.trim() || loading.value || !canAdd.value) return

    const url = normalizeUrl(values.url)

    urlError.value = getUrlProblem(url)

    if (urlError.value) return

    loading.value = true

    try {
        const result = await addEndpoint({
            ...values,
            name: values.name.trim(),
            url,
            isPaused: !enabled
        })

        urlError.value = result.urlError

        if (result.success) {
            open.value = false
            form.value = createEndpointForm()
        }
    } finally {
        loading.value = false
    }
}
</script>
