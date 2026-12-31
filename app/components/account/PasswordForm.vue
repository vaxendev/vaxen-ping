<template>
    <UCard>
        <template #header>
            <CardHeader
                title="Password"
                icon="i-lucide-key-round"
                description="Changing it signs you out on all other devices."
            />
        </template>

        <UForm
            ref="form"
            :schema="passwordChangeSchema"
            :state="state"
            class="flex flex-col gap-5"
            @submit="onSubmit"
        >
            <input
                type="text"
                name="username"
                autocomplete="username"
                :value="user?.username"
                readonly
                hidden
            >

            <UFormField
                v-for="field in fields"
                :key="field.name"
                :label="field.label"
                :name="field.name"
            >
                <PasswordInput
                    v-model="state[field.name]"
                    :label="field.toggleLabel"
                    :autocomplete="field.autocomplete"
                    size="lg"
                    class="w-full max-w-md"
                />
            </UFormField>

            <UButton
                type="submit"
                label="Change password"
                size="lg"
                :loading="saving"
                class="cursor-pointer self-start bg-red-500 hover:bg-red-600 text-white"
            />
        </UForm>
    </UCard>
</template>

<script setup lang="ts">
import { passwordChangeSchema, type PasswordChangeSchema } from '#shared/schemas/account'
import type { FormSubmitEvent } from '@nuxt/ui'

const emit = defineEmits<{
    changed: []
}>()

const { user, redirectIfSignedOut } = useAuth()

const toast = useToast()

const form = useTemplateRef('form')
const saving = ref(false)

const fields = [
    { name: 'currentPassword', label: 'Current password', toggleLabel: 'current password', autocomplete: 'current-password' },
    { name: 'password', label: 'New password', toggleLabel: 'new password', autocomplete: 'new-password' },
    { name: 'confirmPassword', label: 'Confirm new password', toggleLabel: 'password confirmation', autocomplete: 'new-password' }
] as const

const emptyState = { currentPassword: '', password: '', confirmPassword: '' }

const state = reactive({ ...emptyState })

async function onSubmit(event: FormSubmitEvent<PasswordChangeSchema>) {
    saving.value = true

    try {
        await $fetch('/api/account/password', {
            method: 'POST',
            body: event.data
        })

        Object.assign(state, emptyState)
        emit('changed')

        toast.add({
            title: 'Password changed',
            color: 'success',
            icon: 'i-lucide-circle-check'
        })
    } catch (error) {
        if (await redirectIfSignedOut(error)) return

        const { statusCode, message } = getRequestError(error)

        if (statusCode === 403) {
            form.value?.setErrors([{ name: 'currentPassword', message }])

            return
        }

        toast.add({
            title: 'Could not change the password',
            description: message,
            color: 'error',
            icon: 'i-lucide-circle-alert'
        })
    } finally {
        saving.value = false
    }
}
</script>
