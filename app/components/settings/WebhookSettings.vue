<template>
    <UCard>
        <template #header>
            <CardHeader
                title="Webhook Integration"
                icon="i-lucide-webhook"
                description="Configure webhook notifications for endpoint events."
            />
        </template>

        <div class="flex flex-col gap-4">
            <UFormField
                label="Enable Webhook"
                description="Send notifications to an external webhook."
                name="webhookEnabled"
                orientation="horizontal"
                :error="errors.webhookEnabled"
                :ui="{ root: 'items-center gap-4' }"
            >
                <USwitch
                    v-model="form.webhookEnabled"
                    size="lg"
                    :ui="{ base: 'cursor-pointer', thumb: 'bg-white' }"
                />
            </UFormField>

            <USeparator />

            <div class="flex flex-col gap-3 sm:flex-row sm:items-start">
                <UFormField
                    label="Webhook URL"
                    name="webhookUrl"
                    :error="errors.webhookUrl"
                    class="min-w-0 flex-1"
                >
                    <UInput
                        :model-value="form.webhookUrl ?? ''"
                        type="url"
                        icon="i-lucide-link"
                        placeholder="https://discord.com/api/webhooks/..."
                        autocomplete="off"
                        class="w-full"
                        :ui="{ base: 'py-2.5' }"
                        @update:model-value="form.webhookUrl = $event"
                    />
                </UFormField>

                <UButton
                    label="Test Webhook"
                    icon="i-lucide-send"
                    color="neutral"
                    variant="outline"
                    class="shrink-0 cursor-pointer justify-center px-4 py-2.5 sm:mt-6"
                    :loading="testing"
                    :disabled="!form.webhookUrl?.trim() || !!errors.webhookUrl"
                    @click="testWebhook"
                />
            </div>

            <USeparator />

            <fieldset>
                <legend class="text-sm font-medium">
                    Notification Events
                </legend>

                <div class="mt-3 flex flex-col gap-3">
                    <UCheckbox
                        v-model="form.notifyOffline"
                        label="Endpoint Offline"
                        description="Notify when an endpoint becomes unavailable."
                        size="lg"
                        :ui="checkboxUi"
                    />

                    <UCheckbox
                        v-model="form.notifyRecovered"
                        label="Endpoint Recovered"
                        description="Notify when an endpoint comes back online."
                        size="lg"
                        :ui="checkboxUi"
                    />

                    <UCheckbox
                        v-model="form.notifySlow"
                        label="High Response Time"
                        description="Notify when an endpoint responds slowly."
                        size="lg"
                        :ui="checkboxUi"
                    />

                    <UFormField
                        v-if="form.notifySlow"
                        label="Response Time Threshold"
                        name="slowThresholdMs"
                        :error="errors.slowThresholdMs"
                        class="ms-7"
                    >
                        <UInput
                            v-model.number="form.slowThresholdMs"
                            type="number"
                            size="lg"
                            class="w-36"
                            :min="1"
                            :max="30000"
                        >
                            <template #trailing>
                                <span class="text-sm text-muted">ms</span>
                            </template>
                        </UInput>
                    </UFormField>
                </div>
            </fieldset>

            <USeparator />

            <WebhookDeliveries ref="deliveries" />
        </div>
    </UCard>
</template>

<script setup lang="ts">
const form = defineModel<Settings>({ required: true })

defineProps<{
    errors: SettingsErrors
}>()

const checkboxUi = {
    base: 'cursor-pointer',
    label: 'cursor-pointer font-medium',
    indicator: 'text-white'
}

const { redirectIfSignedOut } = useAuth()

const toast = useToast()

const deliveries = useTemplateRef('deliveries')
const testing = ref(false)

async function testWebhook() {
    if (testing.value) return

    testing.value = true

    try {
        await $fetch('/api/settings/webhook/test', {
            method: 'POST',
            body: { url: form.value.webhookUrl }
        })

        toast.add({
            title: 'Test message sent',
            color: 'success',
            icon: 'i-lucide-circle-check'
        })
    } catch (error) {
        if (await redirectIfSignedOut(error)) return

        toast.add({
            title: 'Could not send the test message',
            description: getRequestError(error).message,
            color: 'error',
            icon: 'i-lucide-circle-alert'
        })
    } finally {
        testing.value = false
    }

    await deliveries.value?.refresh()
}
</script>
