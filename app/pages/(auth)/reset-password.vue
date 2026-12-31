<template>
    <UCard class="w-full max-w-md" :ui="{ root: 'rounded-md', body: 'p-6 sm:p-8' }">
        <div class="flex flex-col gap-8">
            <div class="flex flex-col items-center text-center">
                <h1 class="text-3xl font-semibold">
                    {{ status === 'invalid' ? 'Link not valid' : 'Reset password' }}
                </h1>

                <p class="mt-2 text-sm text-muted" role="status">
                    {{ status === 'invalid'
                        ? 'This link is incomplete, expired or already used.'
                        : 'Choose a new password. You will be signed out everywhere.'
                    }}
                </p>
            </div>

            <UButton
                v-if="status === 'invalid'"
                to="/forgot-password"
                label="Request a new link"
                size="xl"
                block
                class="bg-red-600 hover:bg-red-700 active:bg-red-700 disabled:bg-red-600 aria-disabled:bg-red-600 dark:bg-red-600 dark:hover:bg-red-700 font-semibold text-white outline-primary outline-offset-2 focus-visible:outline-2"
            />

            <UForm
                v-else
                :schema="resetPasswordSchema"
                :state="state"
                class="flex flex-col gap-5"
                @submit="onSubmit"
            >
                <UFormField label="New password" name="password">
                    <PasswordInput
                        v-model="state.password"
                        label="new password"
                        autocomplete="new-password"
                        size="xl"
                        class="w-full"
                    />
                </UFormField>

                <UFormField label="Confirm password" name="confirmPassword">
                    <PasswordInput
                        v-model="state.confirmPassword"
                        label="password confirmation"
                        autocomplete="new-password"
                        size="xl"
                        class="w-full"
                    />
                </UFormField>

                <UButton
                    type="submit"
                    label="Reset password"
                    size="xl"
                    :loading="pending"
                    :disabled="status === 'checking'"
                    block
                    class="cursor-pointer bg-red-600 hover:bg-red-700 active:bg-red-700 disabled:bg-red-600 aria-disabled:bg-red-600 dark:bg-red-600 dark:hover:bg-red-700 font-semibold text-white outline-primary outline-offset-2 focus-visible:outline-2"
                />
            </UForm>

            <NuxtLink
                to="/login"
                class="flex items-center justify-center gap-2 text-sm text-muted hover:text-highlighted transition-colors rounded-sm outline-primary outline-offset-2 focus-visible:outline-2"
            >
                <UIcon name="i-lucide-arrow-left" class="size-4" />
                Back to log in
            </NuxtLink>
        </div>
    </UCard>
</template>

<script setup lang="ts">
import { resetPasswordSchema, type ResetPasswordSchema } from '#shared/schemas/auth'
import type { FormSubmitEvent } from '@nuxt/ui'

definePageMeta({
    layout: 'auth',
    // Otherwise the router looks for the fragment on the page and logs it in development
    scrollToTop: false
})

useHead({ title: 'Reset password' })

const { isAuthenticated, fetchSession, clearSession } = useAuth()

const toast = useToast()

const status = ref<'checking' | 'ready' | 'invalid'>('checking')
const pending = ref(false)

const state = reactive({
    token: '',
    password: '',
    confirmPassword: ''
})

onMounted(() => {
    state.token = takeLinkToken() ?? ''
    status.value = state.token ? 'ready' : 'invalid'
})

async function onSubmit(event: FormSubmitEvent<ResetPasswordSchema>) {
    pending.value = true

    try {
        await $fetch('/api/auth/reset-password', {
            method: 'POST',
            body: event.data
        })
    } catch (error) {
        const { statusCode, message } = getRequestError(error)

        if (statusCode === 400) {
            status.value = 'invalid'
        } else {
            toast.add({
                title: 'Could not reset the password',
                description: message,
                color: 'error',
                icon: 'i-lucide-circle-alert'
            })
        }

        return
    } finally {
        pending.value = false
    }

    // The browser can still be signed in to another account than the one that was reset
    await fetchSession().catch(clearSession)
    clearNuxtData()

    toast.add({
        title: 'Password changed',
        description: isAuthenticated.value ? undefined : 'Log in with your new password.',
        color: 'success',
        icon: 'i-lucide-circle-check'
    })

    await navigateTo('/login', { replace: true })
}
</script>
