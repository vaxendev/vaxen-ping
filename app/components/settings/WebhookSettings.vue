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
            <div class="flex items-center justify-between gap-4">
                <div>
                    <h3 class="text-sm font-medium">
                        Enable Webhook
                    </h3>

                    <p class="text-sm text-muted">
                        Send notifications to an external webhook.
                    </p>
                </div>

                <USwitch
                    v-model="enableWebhook"
                    color="primary"
                    size="lg"
                    :ui="{
                        base: 'cursor-pointer',
                        thumb: 'bg-white'
                    }"
                />
            </div>

            <USeparator />

            <div class="flex flex-col gap-2">
                <h3 class="text-sm font-medium">
                    Webhook URL
                </h3>

                <div class="flex items-center gap-3">
                    <UInput
                        v-model="webhookUrl"
                        icon="i-lucide-link"
                        placeholder="https://discord.com/api/webhooks/..."
                        color="primary"
                        variant="outline"
                        class="min-w-0 flex-1"
                        :ui="{ base: 'py-2.5' }"
                    />

                    <UButton
                        label="Test Webhook"
                        icon="i-lucide-send"
                        color="neutral"
                        variant="outline"
                        class="shrink-0 cursor-pointer px-4 py-2.5"
                        :disabled="!enableWebhook || !webhookUrl.trim()"
                    />
                </div>

                <p class="text-xs text-muted">
                    Notifications will be sent to this URL.
                </p>
            </div>

            <USeparator />

            <div>
                <h3 class="text-sm font-medium">
                    Notification Events
                </h3>

                <p class="text-sm text-muted">
                    Select which events trigger a notification.
                </p>

                <div class="mt-4 flex flex-col gap-3">
                    <UCheckbox
                        v-model="notifyOffline"
                        label="Endpoint Offline"
                        description="Notify when an endpoint becomes unavailable."
                        color="primary"
                        size="lg"
                        :ui="{
                            base: 'cursor-pointer',
                            label: 'cursor-pointer font-medium',
                            indicator: 'text-white'
                        }"
                    />

                    <UCheckbox
                        v-model="notifyRecovered"
                        label="Endpoint Recovered"
                        description="Notify when an endpoint comes back online."
                        color="primary"
                        size="lg"
                        :ui="{
                            base: 'cursor-pointer',
                            label: 'cursor-pointer font-medium',
                            indicator: 'text-white'
                        }"
                    />

                    <UCheckbox
                        v-model="notifyHighResponseTime"
                        label="High Response Time"
                        description="Notify when an endpoint responds slowly."
                        color="primary"
                        size="lg"
                        :ui="{
                            base: 'cursor-pointer',
                            label: 'cursor-pointer font-medium',
                            indicator: 'text-white'
                        }"
                    />
                </div>
            </div>

            <USeparator />

            <div class="flex items-center justify-between">
                <div>
                    <h3 class="text-sm font-medium">
                        Response Time Threshold
                    </h3>
    
                    <p class="text-sm text-muted">
                        Maximum acceptable response time before an alert is sent.
                    </p>
                </div>

                <UInput
                    v-model.number="responseTimeThreshold"
                    type="number"
                    color="primary"
                    variant="outline"
                    size="lg"
                    class="w-32"
                    :min="1"
                    :disabled="!notifyHighResponseTime"
                >
                    <template #trailing>
                        <span class="text-sm text-muted">
                            ms
                        </span>
                    </template>
                </UInput>
            </div>
        </div>
    </UCard>
</template>

<script setup lang="ts">
const enableWebhook = ref(true)
const webhookUrl = ref('')

const notifyOffline = ref(true)
const notifyRecovered = ref(false)
const notifyHighResponseTime = ref(false)

const responseTimeThreshold = ref(1000)
</script>