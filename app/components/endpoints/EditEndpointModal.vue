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

            <div v-else-if="loaded" class="flex flex-col gap-3">
                <UFormField label="Endpoint Name" required>
                    <UInput
                        v-model="form.name"
                        placeholder="e.g. Production API"
                        class="w-full"
                    />
                </UFormField>

                <UFormField label="Endpoint URL" required>
                    <UInput
                        v-model="form.url"
                        icon="i-lucide-link"
                        placeholder="https://api.example.com/health"
                        type="url"
                        class="w-full"
                    />
                </UFormField>

                <USeparator class="my-3" />

                <h2 class="text-sm font-semibold">
                    Monitoring Settings
                </h2>

                <div class="grid grid-cols-2 gap-3">
                    <UFormField label="HTTP Method">
                        <USelect
                            v-model="form.method"
                            :items="['GET', 'HEAD']"
                            class="w-full"
                        />
                    </UFormField>

                    <UFormField label="Check Interval">
                        <USelect
                            v-model="form.interval"
                            :items="intervals"
                            class="w-full"
                        />
                    </UFormField>

                    <UFormField label="Request Timeout">
                        <USelect
                            v-model="form.timeout"
                            :items="timeouts"
                            class="w-full"
                        />
                    </UFormField>
                </div>

                <div class="flex items-center justify-between gap-3 rounded-lg border border-default p-3">
                    <div class="flex flex-col gap-1">
                        <span class="text-sm font-medium">
                            Enable Monitoring
                        </span>

                        <span class="text-xs text-muted">
                            Enable automatic endpoint checks.
                        </span>
                    </div>

                    <USwitch
                        v-model="enabled"
                        color="primary"
                        aria-label="Enable Monitoring"
                        :ui="{
                            base: 'cursor-pointer data-[state=checked]:bg-red-500',
                            thumb: 'bg-white'
                        }"
                    />
                </div>
            </div>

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
                    @click="handleUpdate"
                />
            </div>
        </template>
    </UModal>
</template>

<script setup lang="ts">
interface EndpointResponse {
    id: string
    name: string
    url: string
    method: 'GET' | 'HEAD'
    interval: number
    timeout: number
    isPaused: boolean
}

const open = defineModel<boolean>('open', {
    default: false
})

const props = defineProps<{
    endpointId: string | null
}>()

const { updateEndpoint } = useEndpointActions()
const toast = useToast()

const enabled = ref(true)
const loading = ref(false)
const fetching = ref(false)
const loaded = ref(false)

const form = reactive({
    name: '',
    url: '',
    method: 'GET' as 'GET' | 'HEAD',
    interval: 60,
    timeout: 5000
})

const intervals = [
    { label: '30 seconds', value: 30 },
    { label: '1 minute', value: 60 },
    { label: '5 minutes', value: 300 },
    { label: '30 minutes', value: 1800 }
]

const timeouts = [
    { label: '5 seconds', value: 5000 },
    { label: '10 seconds', value: 10000 },
    { label: '15 seconds', value: 15000 },
    { label: '30 seconds', value: 30000 }
]

watch(
    [open, () => props.endpointId],
    async ([isOpen, id], _, onCleanup) => {
        loaded.value = false

        if (!isOpen || !id) {
            fetching.value = false
            return
        }

        const controller = new AbortController()

        onCleanup(() => controller.abort())

        fetching.value = true

        try {
            const endpoint = await $fetch<EndpointResponse>(`/api/endpoints/${id}`, {
                signal: controller.signal
            })

            if (controller.signal.aborted) return

            Object.assign(form, {
                name: endpoint.name,
                url: endpoint.url,
                method: endpoint.method === 'HEAD' ? 'HEAD' : 'GET',
                interval: endpoint.interval,
                timeout: endpoint.timeout
            })

            enabled.value = !endpoint.isPaused
            loaded.value = true
        } catch {
            if (controller.signal.aborted) return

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
    if (
        !props.endpointId ||
        !loaded.value ||
        fetching.value ||
        !form.name.trim() ||
        !form.url.trim() ||
        loading.value
    ) return

    loading.value = true

    try {
        const success = await updateEndpoint(props.endpointId, {
            ...form,
            name: form.name.trim(),
            url: form.url.trim(),
            isPaused: !enabled.value
        })

        if (success) {
            open.value = false
        }
    } finally {
        loading.value = false
    }
}
</script>