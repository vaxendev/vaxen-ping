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
            :disabled="!canAddEndpoint"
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
            <div class="flex flex-col gap-3">
                <UFormField
                    label="Endpoint Name"
                    name="name"
                    required
                >
                    <UInput
                        v-model="form.name"
                        placeholder="e.g. Production API"
                        class="w-full"
                        size="md"
                    />
                </UFormField>

                <UFormField
                    label="Endpoint URL"
                    name="url"
                    :error="urlError"
                    required
                >
                    <UInput
                        v-model="form.url"
                        icon="i-lucide-link"
                        placeholder="https://api.example.com/health"
                        type="url"
                        class="w-full"
                        size="md"
                    />
                </UFormField>
            </div>

            <USeparator class="my-3 mt-5" />

            <div class="flex flex-col gap-3">
                <h2 class="text-sm font-semibold text-default">
                    Monitoring Settings
                </h2>

                <div class="grid grid-cols-2 gap-3">
                    <UFormField label="HTTP METHOD" name="method">
                        <USelect
                            v-model="form.method"
                            :items="['GET', 'HEAD']"
                            class="w-full"
                        />
                    </UFormField>

                    <UFormField label="Check Interval" name="interval">
                        <USelect
                            v-model="form.interval"
                            :items="intervals"
                            class="w-full"
                        />
                    </UFormField>

                    <UFormField label="Request Timeout" name="timeout">
                        <USelect
                            v-model="form.timeout"
                            :items="timeouts"
                            class="w-full"
                        />
                    </UFormField>

                    <UFormField label="Expected Status" name="expectedStatus">
                        <USelect
                            :items="['2xx', '200', '201', '204']"
                            default-value="2xx"
                            class="w-full"
                        />
                    </UFormField>
                </div>

                <div class="flex items-center justify-between gap-3 rounded-lg border border-default p-3">
                    <div class="flex flex-col gap-1">
                        <span class="text-sm font-medium text-default">
                            Enable Monitoring
                        </span>

                        <span class="text-xs text-muted">
                            Start monitoring after creation.
                        </span>
                    </div>

                    <USwitch
                        v-model="enabled"
                        size="md"
                        color="primary"
                        aria-label="Enable Monitoring"
                        :ui="{
                            base: 'cursor-pointer data-[state=checked]:bg-red-500',
                            thumb:'bg-white'
                        }"
                    />
                </div>
            </div>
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
                    :disabled="!form.name.trim() || !form.url.trim() || !canAddEndpoint"
                    @click="handleAdd"
                />
            </div>
        </template>
    </UModal>
</template>

<script setup lang="ts">
const open = ref(false)
const enabled = ref(true)
const loading = ref(false)
const urlError = ref<string>()

const { addEndpoint } = useEndpointActions()

const { status, isLimitReached } = useEndpoints()

const canAddEndpoint = computed(() =>
    status.value === 'success' && !isLimitReached.value
)

const form = reactive({
    name: '',
    url: '',
    method: 'GET' as 'GET' | 'HEAD',
    interval: 60,
    timeout: 5000
})

watch(() => form.url, () => {
    urlError.value = undefined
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

const handleAdd = async () => {
    if (!form.name.trim() || !form.url.trim() || loading.value || !canAddEndpoint.value) return

    loading.value = true

    try {
        const result = await addEndpoint({
            ...form,
            name: form.name.trim(),
            url: normalizeUrl(form.url),
            isPaused: !enabled.value
        })

        urlError.value = result.urlError

        if (result.success) {
            open.value = false

            Object.assign(form, {
                name: '',
                url: '',
                method: 'GET',
                interval: 60,
                timeout: 5000
            })

            enabled.value = true
        }
    } finally {
        loading.value = false
    }
}

const normalizeUrl = (url: string) => {
    const value = url.trim()

    if (/^[a-z][a-z\d+.-]*:\/\//i.test(value)) {
        return value
    }

    return `https://${value}`
}
</script>