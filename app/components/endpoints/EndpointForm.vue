<template>
    <form novalidate class="flex flex-col gap-3">
        <UFormField label="Name" name="name" required>
            <UInput
                v-model="form.name"
                placeholder="e.g. Production API"
                maxlength="100"
                autofocus
                autocomplete="off"
                class="w-full"
            />
        </UFormField>

        <UFormField label="URL" name="url" :error="urlError" required>
            <UInput
                v-model="form.url"
                icon="i-lucide-link"
                placeholder="https://api.example.com/health"
                type="url"
                autocomplete="off"
                class="w-full"
            />
        </UFormField>

        <USeparator class="my-2" />

        <div class="grid grid-cols-2 gap-3">
            <UFormField label="Method" name="method">
                <USelect
                    v-model="form.method"
                    :items="['GET', 'HEAD']"
                    class="w-full"
                />
            </UFormField>

            <UFormField label="Expected status" name="expectedStatus">
                <USelect
                    v-model="form.expectedStatus"
                    :items="expectedStatuses"
                    class="w-full"
                />
            </UFormField>

            <UFormField label="Check interval" name="interval">
                <USelect
                    v-model="form.interval"
                    :items="intervals"
                    class="w-full"
                />
            </UFormField>

            <UFormField label="Request timeout" name="timeout">
                <USelect
                    v-model="form.timeout"
                    :items="timeouts"
                    class="w-full"
                />
            </UFormField>
        </div>

        <USwitch
            v-model="form.enabled"
            label="Check automatically"
            class="mt-2"
        />
    </form>
</template>

<script setup lang="ts">
import type { EndpointFormState } from '~/types/endpoint'

const form = defineModel<EndpointFormState>({ required: true })

defineProps<{
    urlError?: string
}>()

// Built once from the starting values, so that a custom value can be picked again
const intervals = withCurrentOption(intervalOptions, form.value.interval, formatDuration)
const timeouts = withCurrentOption(timeoutOptions, form.value.timeout, formatTimeout)
const expectedStatuses = withCurrentOption(expectedStatusOptions, form.value.expectedStatus, String)
</script>
