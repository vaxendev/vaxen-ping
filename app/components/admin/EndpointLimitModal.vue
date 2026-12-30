<template>
    <UModal
        v-model:open="open"
        title="Change endpoint limit"
        :description="user?.username"
    >
        <template #body>
            <form :id="formId" @submit.prevent="save">
                <UFormField
                    label="Endpoint limit"
                    :help="isBelowUsage
                        ? `${user?.username} already has ${user?.endpointCount === 1 ? '1 endpoint. It stays' : `${user?.endpointCount} endpoints. They stay`}, but new ones cannot be added.`
                        : `From 0 to ${maxLimit}`"
                >
                    <UInput
                        v-model.number="limit"
                        type="number"
                        min="0"
                        :max="maxLimit"
                        step="1"
                        autofocus
                        class="w-32"
                    />
                </UFormField>
            </form>
        </template>

        <template #footer>
            <div class="flex w-full justify-end gap-3">
                <UButton
                    label="Cancel"
                    color="neutral"
                    variant="outline"
                    class="cursor-pointer"
                    :disabled="saving"
                    @click="open = false"
                />

                <UButton
                    type="submit"
                    :form="formId"
                    label="Save changes"
                    class="cursor-pointer bg-red-500 hover:bg-red-600 disabled:bg-red-500 text-white"
                    :loading="saving"
                    :disabled="!canSave"
                />
            </div>
        </template>
    </UModal>
</template>

<script setup lang="ts">
const maxLimit = 1000

const open = defineModel<boolean>('open', { default: false })

const props = defineProps<{
    user: { username: string, endpointLimit: number, endpointCount: number } | null
    update: (endpointLimit: number) => Promise<boolean>
}>()

const formId = useId()
const limit = ref<number | string>('')
const saving = ref(false)

// The input returns an empty string while it holds no number
const newLimit = computed(() => {
    const value = limit.value

    return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= maxLimit
        ? value
        : null
})

const canSave = computed(() =>
    newLimit.value !== null && newLimit.value !== props.user?.endpointLimit
)

const isBelowUsage = computed(() =>
    newLimit.value !== null && newLimit.value < (props.user?.endpointCount ?? 0)
)

watch(open, (isOpen) => {
    if (isOpen) limit.value = props.user?.endpointLimit ?? ''
})

async function save() {
    if (newLimit.value === null || !canSave.value || saving.value) return

    saving.value = true

    try {
        if (await props.update(newLimit.value)) open.value = false
    } finally {
        saving.value = false
    }
}
</script>
