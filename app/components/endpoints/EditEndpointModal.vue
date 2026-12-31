<template>
    <UModal
        v-model:open="open"
        title="Edit Endpoint"
        description="Update your endpoint configuration."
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
        <template #title>
            <span class="absolute left-0 top-1/2 -translate-y-1/2 flex items-center justify-center size-10 rounded-lg bg-red-400/10">
                <UIcon
                    name="i-lucide-pencil"
                    class="size-5 text-red-400"
                />
            </span>

            Edit Endpoint
        </template>

        <template #body>
            <div
                v-if="fetching"
                class="flex h-48 items-center justify-center"
            >
                <UIcon
                    name="i-lucide-loader-circle"
                    class="size-6 animate-spin text-muted"
                />
            </div>

            <EndpointForm
                v-else-if="loaded"
                :id="formId"
                v-model="form"
                :url-error="urlError"
                @submit.prevent="handleUpdate"
            />

            <p v-else class="py-8 text-center text-sm text-muted">
                Failed to load endpoint details.
            </p>
        </template>

        <template #footer>
            <div class="flex w-full justify-end gap-3">
                <UButton
                    label="Cancel"
                    color="neutral"
                    variant="outline"
                    :disabled="loading"
                    @click="open = false"
                />

                <UButton
                    icon="i-lucide-check"
                    label="Save changes"
                    size="lg"
                    class="bg-red-500 hover:bg-red-600 text-white cursor-pointer"
                    :loading="loading"
                    :disabled="fetching || !loaded || !form.name.trim() || !form.url.trim()"
                    type="submit"
                    :form="formId"
                />
            </div>
        </template>
    </UModal>
</template>

<script setup lang="ts">
import type { EndpointFormState } from '~/types/endpoint'

const open = defineModel<boolean>('open', {
    default: false
})

const props = defineProps<{
    endpointId: string | null
}>()

const { updateEndpoint } = useEndpointActions()
const { redirectIfSignedOut } = useAuth()
const toast = useToast()

const loading = ref(false)
const fetching = ref(false)
const loaded = ref(false)
const urlError = ref<string>()
const form = ref(createEndpointForm())
const formId = useId()

watch(() => form.value.url, () => {
    urlError.value = undefined
})

watch(
    [open, () => props.endpointId],
    async ([isOpen, id], _, onCleanup) => {
        // Keeps the content in place while the closing animation runs
        if (!isOpen || !id) return

        loaded.value = false
        urlError.value = undefined

        const controller = new AbortController()

        onCleanup(() => controller.abort())

        fetching.value = true

        try {
            const { isPaused, ...endpoint } = await $fetch<Omit<EndpointFormState, 'enabled'> & { isPaused: boolean }>(
                `/api/endpoints/${id}`,
                { signal: controller.signal }
            )

            if (controller.signal.aborted) return

            form.value = {
                name: endpoint.name,
                url: endpoint.url,
                method: endpoint.method,
                interval: endpoint.interval,
                timeout: endpoint.timeout,
                expectedStatus: endpoint.expectedStatus,
                enabled: !isPaused
            }

            loaded.value = true
        } catch (error) {
            if (controller.signal.aborted) return
            if (await redirectIfSignedOut(error)) return

            toast.add({
                title: 'Failed to load endpoint',
                color: 'error'
            })
        } finally {
            if (!controller.signal.aborted) {
                fetching.value = false
            }
        }
    },
    { immediate: true }
)

const handleUpdate = async () => {
    const { enabled, ...values } = form.value
    const id = props.endpointId

    if (
        !id ||
        !loaded.value ||
        !values.name.trim() ||
        !values.url.trim() ||
        loading.value
    ) return

    const url = normalizeUrl(values.url)

    urlError.value = getUrlProblem(url)

    if (urlError.value) return

    loading.value = true

    try {
        const result = await updateEndpoint(id, {
            ...values,
            name: values.name.trim(),
            url,
            isPaused: !enabled
        })

        // Another endpoint may have been opened while this one was being saved
        if (props.endpointId !== id) return

        urlError.value = result.urlError

        if (result.success) {
            open.value = false
        }
    } finally {
        loading.value = false
    }
}
</script>
