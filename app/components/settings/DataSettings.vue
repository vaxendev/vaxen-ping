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
            <UFormField
                label="Log Retention"
                description="Shorter retention also shortens the uptime history."
                name="logRetentionDays"
                orientation="horizontal"
                :error="errors.logRetentionDays"
                :ui="{ root: 'items-center gap-4' }"
            >
                <USelect
                    v-model="form.logRetentionDays"
                    :items="retentionOptions"
                    class="w-36"
                    :content="{ bodyLock: false }"
                />
            </UFormField>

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
                    to="/api/logs/export"
                    external
                    download
                    :loading="exporting"
                    @click.prevent="exportLogs"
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
                    @click="confirming = true"
                />
            </div>
        </div>

        <UModal
            v-model:open="confirming"
            title="Clear all logs?"
            description="All check records are deleted for good. Your endpoints stay."
        >
            <template #footer>
                <div class="flex w-full justify-end gap-3">
                    <UButton
                        label="Cancel"
                        color="neutral"
                        variant="outline"
                        class="cursor-pointer"
                        :disabled="clearing"
                        @click="confirming = false"
                    />

                    <UButton
                        label="Clear Logs"
                        icon="i-lucide-trash-2"
                        color="error"
                        class="cursor-pointer text-white"
                        :ui="{ leadingIcon: 'text-white' }"
                        :loading="clearing"
                        @click="clearLogs"
                    />
                </div>
            </template>
        </UModal>
    </UCard>
</template>

<script setup lang="ts">
const form = defineModel<Settings>({ required: true })

defineProps<{
    errors: SettingsErrors
}>()

const { user, redirectIfSignedOut } = useAuth()

const toast = useToast()

const confirming = ref(false)
const clearing = ref(false)
const exporting = ref(false)

const retentionOptions = retentionDays.map(value => ({ label: `${value} days`, value: value as number }))

// The browser would save the error answer of an expired session as a file
async function exportLogs() {
    if (exporting.value) return

    exporting.value = true

    try {
        await $fetch('/api/auth/session')

        Object.assign(document.createElement('a'), { href: '/api/logs/export', download: '' }).click()
    } catch (error) {
        if (await redirectIfSignedOut(error)) return

        toast.add({
            title: 'Could not export the logs',
            description: getRequestError(error).message,
            color: 'error',
            icon: 'i-lucide-circle-alert'
        })
    } finally {
        exporting.value = false
    }
}

async function clearLogs() {
    if (clearing.value) return

    clearing.value = true

    try {
        const { count } = await $fetch('/api/logs', { method: 'DELETE' })

        await refreshNuxtData(Object.values(getLogKeys(user.value?.id)))

        confirming.value = false

        toast.add({
            title: 'Logs cleared',
            description: `${count} ${count === 1 ? 'record' : 'records'} deleted`,
            color: 'success',
            icon: 'i-lucide-circle-check'
        })
    } catch (error) {
        if (await redirectIfSignedOut(error)) return

        toast.add({
            title: 'Could not clear the logs',
            description: getRequestError(error).message,
            color: 'error',
            icon: 'i-lucide-circle-alert'
        })
    } finally {
        clearing.value = false
    }
}
</script>
