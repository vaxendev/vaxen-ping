<template>
    <UCard>
        <template #header>
            <CardHeader
                title="General Settings"
                icon="i-lucide-settings"
                description="Configure your default monitoring behavior."
            />
        </template>

        <div class="flex flex-col gap-4">
            <div class="flex items-center justify-between gap-4">
                <div>
                    <h3 class="text-sm font-medium">
                        Check Interval
                    </h3>

                    <p class="text-sm text-muted">
                        How often endpoints are checked.
                    </p>
                </div>

                <USelect
                    v-model="checkInterval"
                    :items="intervalOptions"
                    color="primary"
                    variant="outline"
                    class="w-36"
                    :content="{ bodyLock: false }"
                />
            </div>

            <USeparator />

            <div class="flex items-center justify-between gap-4">
                <div>
                    <h3 class="text-sm font-medium">
                        Request Timeout
                    </h3>

                    <p class="text-sm text-muted">
                        Maximum time to wait for a response.
                    </p>
                </div>

                <USelect
                    v-model="requestTimeout"
                    :items="intervalOptions"
                    color="primary"
                    variant="outline"
                    class="w-36"
                    :content="{ bodyLock: false }"
                />
            </div>

            <USeparator />

            <div class="flex items-center justify-between gap-4">
                <div>
                    <h3 class="text-sm font-medium">
                        Auto Monitoring
                    </h3>

                    <p class="text-sm text-muted">
                        Automatically check all active endpoints.
                    </p>
                </div>

                <USwitch 
                    v-model="autoMonitoring"
                    color="primary"
                    size="lg"
                    :ui="{ 
                        base: 'cursor-pointer',
                        thumb: 'bg-white'
                    }"
                />
            </div>
        </div>
    </UCard>
</template>

<script setup lang="ts">
const checkInterval = ref(5)
const requestTimeout = ref(5)
const autoMonitoring = ref(true)

const intervalOptions = [5, 10, 15, 30, 60].map(value => ({
    label: `${value} seconds`,
    value
}))
</script>