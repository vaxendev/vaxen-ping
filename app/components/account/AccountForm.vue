<template>
    <UCard v-if="user">
        <UForm
            ref="form"
            :schema="accountUpdateSchema"
            :state="changes"
            class="flex flex-col gap-5"
            @submit="onSubmit"
        >
            <UFormField label="Username" name="username">
                <UInput
                    v-model="state.username"
                    autocomplete="username"
                    size="lg"
                    class="w-full max-w-md"
                />
            </UFormField>

            <UFormField label="Email" name="email">
                <UInput
                    v-model="state.email"
                    type="email"
                    autocomplete="email"
                    size="lg"
                    class="w-full max-w-md"
                />
            </UFormField>

            <UFormField
                v-if="changes.email !== undefined"
                label="Current password"
                name="currentPassword"
                help="Needed to change your email address."
            >
                <PasswordInput
                    v-model="state.currentPassword"
                    label="current password"
                    autocomplete="current-password"
                    size="lg"
                    class="w-full max-w-md"
                />
            </UFormField>

            <UButton
                type="submit"
                label="Save changes"
                size="lg"
                :loading="saving"
                :disabled="!hasChanges"
                class="cursor-pointer self-start bg-red-500 hover:bg-red-600 disabled:bg-red-500 text-white"
            />
        </UForm>

        <USeparator class="my-6" />

        <dl class="flex flex-col gap-4 text-sm">
            <div class="flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <dt class="text-muted">
                    Email status
                </dt>

                <dd class="flex items-center gap-3">
                    <span class="flex items-center gap-1.5">
                        <UIcon
                            :name="user.emailVerifiedAt ? 'i-lucide-circle-check' : 'i-lucide-circle-alert'"
                            :class="['size-4', user.emailVerifiedAt ? 'text-success' : 'text-warning']"
                        />
                        {{ user.emailVerifiedAt ? 'Verified' : 'Not verified' }}
                    </span>

                    <UButton
                        v-if="!user.emailVerifiedAt"
                        label="Resend link"
                        color="neutral"
                        variant="outline"
                        size="sm"
                        :loading="sending"
                        class="cursor-pointer"
                        @click="resend"
                    />
                </dd>
            </div>

            <div class="flex min-h-8 items-center justify-between gap-4">
                <dt class="text-muted">
                    Member since
                </dt>

                <dd>
                    <NuxtTime :datetime="user.createdAt" locale="en-GB" date-style="long" />
                </dd>
            </div>
        </dl>
    </UCard>
</template>

<script setup lang="ts">
import { accountUpdateSchema, type AccountUpdateSchema } from '#shared/schemas/account'
import type { FormSubmitEvent } from '@nuxt/ui'

const { user, fetchSession, redirectIfSignedOut } = useAuth()

const toast = useToast()

const form = useTemplateRef('form')
const saving = ref(false)
const sending = ref(false)

const state = reactive({
    username: user.value?.username ?? '',
    email: user.value?.email ?? '',
    currentPassword: ''
})

const changes = computed(() => {
    const email = state.email !== user.value?.email ? state.email : undefined

    return {
        username: state.username !== user.value?.username ? state.username : undefined,
        email,
        currentPassword: email === undefined ? undefined : state.currentPassword
    }
})

const hasChanges = computed(() =>
    changes.value.username !== undefined || changes.value.email !== undefined
)

async function onSubmit(event: FormSubmitEvent<AccountUpdateSchema>) {
    saving.value = true

    try {
        await $fetch('/api/account', {
            method: 'PATCH',
            body: event.data
        })

        await fetchSession()

        state.username = user.value?.username ?? ''
        state.email = user.value?.email ?? ''
        state.currentPassword = ''

        toast.add({
            title: 'Account updated',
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
            title: 'Could not update the account',
            description: message,
            color: 'error',
            icon: 'i-lucide-circle-alert'
        })
    } finally {
        saving.value = false
    }
}

async function resend() {
    sending.value = true

    try {
        await $fetch('/api/account/verification', { method: 'POST' })

        toast.add({
            title: 'Verification link sent',
            description: user.value?.email,
            color: 'success',
            icon: 'i-lucide-circle-check'
        })
    } catch (error) {
        if (await redirectIfSignedOut(error)) return

        const { statusCode, message } = getRequestError(error)

        if (statusCode === 409) {
            await fetchSession().catch(() => {})

            return
        }

        toast.add({
            title: 'Could not send the link',
            description: message,
            color: 'error',
            icon: 'i-lucide-circle-alert'
        })
    } finally {
        sending.value = false
    }
}
</script>
