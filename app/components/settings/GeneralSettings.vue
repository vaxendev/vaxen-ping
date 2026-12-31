<template>
    <UCard>
        <template #header>
            <CardHeader
                title="General Settings"
                icon="i-lucide-settings"
                description="Defaults for new endpoints."
            />
        </template>

        <div class="flex flex-col gap-4">
            <UFormField
                label="Check Interval"
                description="How often endpoints are checked."
                name="defaultInterval"
                orientation="horizontal"
                :error="errors.defaultInterval"
                :ui="{ root: 'items-center gap-4' }"
            >
                <USelect
                    v-model="form.defaultInterval"
                    :items="intervals"
                    class="w-36"
                    :content="{ bodyLock: false }"
                />
            </UFormField>

            <USeparator />

            <UFormField
                label="Request Timeout"
                description="Maximum time to wait for a response."
                name="defaultTimeout"
                orientation="horizontal"
                :error="errors.defaultTimeout"
                :ui="{ root: 'items-center gap-4' }"
            >
                <USelect
                    v-model="form.defaultTimeout"
                    :items="timeouts"
                    class="w-36"
                    :content="{ bodyLock: false }"
                />
            </UFormField>

            <USeparator />

            <UFormField
                label="Auto Monitoring"
                description="Start monitoring new endpoints automatically."
                name="autoMonitoring"
                orientation="horizontal"
                :error="errors.autoMonitoring"
                :ui="{ root: 'items-center gap-4' }"
            >
                <USwitch
                    v-model="form.autoMonitoring"
                    size="lg"
                    :ui="{ base: 'cursor-pointer', thumb: 'bg-white' }"
                />
            </UFormField>
        </div>
    </UCard>
</template>

<script setup lang="ts">
const form = defineModel<Settings>({ required: true })

defineProps<{
    errors: SettingsErrors
}>()

// Built once from the saved values, so that a custom value can be picked again
const intervals = withCurrentOption(intervalOptions, form.value.defaultInterval, formatDuration)
const timeouts = withCurrentOption(timeoutOptions, form.value.defaultTimeout, formatTimeout)
</script>
