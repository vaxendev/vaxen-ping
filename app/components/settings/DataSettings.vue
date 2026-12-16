<template>
    <UCard>
        <template #header>
            <CardHeader
                title="Data Management"
                icon="i-lucide-database"
                description="Manage your monitoring history and stored data."
            />
        </template>

        <div class="flex flex-col gap-4">
            <div class="flex items-center justify-between gap-4">
                <div>
                    <h3 class="text-sm font-medium">
                        Log Retention
                    </h3>

                    <p class="text-sm text-muted">
                        How long check history is stored.
                    </p>
                </div>

                <USelect
                    v-model="logRetention"
                    :items="retentionOptions"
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
                        Export Logs
                    </h3>

                    <p class="text-sm text-muted">
                        Download your check history as a CSV file.
                    </p>
                </div>

                <UButton
                    label="Export CSV"
                    icon="i-lucide-download"
                    color="neutral"
                    variant="outline"
                    class="w-36 shrink-0 cursor-pointer justify-center py-2.5"
                />
            </div>

            <USeparator />

            <div class="flex items-center justify-between gap-4">
                <div>
                    <h3 class="text-sm font-medium">
                        Clear History
                    </h3>

                    <p class="text-sm text-muted">
                        Permanently delete all check records.
                    </p>
                </div>

                <UButton
                    label="Clear Logs"
                    icon="i-lucide-trash-2"
                    color="primary"
                    variant="outline"
                    class="w-36 shrink-0 cursor-pointer justify-center px-3 py-2.5"
                />
            </div>
        </div>
    </UCard>
</template>

<script setup lang="ts">
const logRetention = ref(30)

const retentionOptions = [
    { label: '7 days', value: 7 },
    { label: '14 days', value: 14 },
    { label: '30 days', value: 30 },
    { label: '90 days', value: 90 },
    { label: 'Forever', value: 0 }
]
</script>