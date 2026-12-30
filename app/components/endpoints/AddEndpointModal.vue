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
            <div
                v-if="!ready"
                class="flex h-72 items-center justify-center"
            >
                <UIcon
                    name="i-lucide-loader-circle"
                    class="size-6 animate-spin text-muted"
                />
            </div>

            <EndpointForm
                v-else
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
                    :disabled="!ready || !form.name.trim() || !form.url.trim() || !canAdd"
                    type="submit"
                    :form="formId"
                />
            </div>
        </template>
    </UModal>
</template>

<script setup lang="ts">
const open = ref(false)
const ready = ref(false)
const loading = ref(false)
const urlError = ref<string>()
const form = ref(createEndpointForm())
const formId = useId()

const { addEndpoint } = useEndpointActions()
const { redirectIfSignedOut } = useAuth()

const { isLimitReached, canAdd } = useEndpoints()

watch(() => form.value.url, () => {
    urlError.value = undefined
})

watch(open, async (isOpen, _, onCleanup) => {
    // Keeps the content in place while the closing animation runs
    if (!isOpen) return

    ready.value = false

    const controller = new AbortController()
    // ofetch ignores its timeout option next to a signal
    const timer = setTimeout(() => controller.abort(), 5000)
    let superseded = false

    onCleanup(() => {
        superseded = true
        controller.abort()
    })

    const settings = await $fetch<Settings>('/api/settings', {
        signal: controller.signal
    }).catch(async (error) => {
        await redirectIfSignedOut(error)

        return defaultSettings
    })

    clearTimeout(timer)

    if (superseded) return

    form.value = createEndpointForm({
        interval: settings.defaultInterval,
        timeout: settings.defaultTimeout,
        enabled: settings.autoMonitoring
    })
    urlError.value = undefined
    ready.value = true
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
        }
    } finally {
        loading.value = false
    }
}
</script>
