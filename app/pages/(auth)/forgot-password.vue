<template>
    <UCard class="w-full max-w-md" :ui="{ root: 'rounded-md', body: 'p-6 sm:p-8' }">
        <div class="flex flex-col gap-8">
            <div class="flex flex-col items-center text-center">
                <h1 class="text-3xl font-semibold">
                    {{ sent ? 'Check your inbox' : 'Forgot password?' }}
                </h1>

                <p class="mt-2 text-sm text-muted" role="status">
                    {{ sent
                        ? 'If an account uses this address, a link is on its way.'
                        : 'Enter your email address to get a reset link.'
                    }}
                </p>
            </div>

            <UForm
                v-if="!sent"
                :schema="forgotPasswordSchema"
                :state="state"
                class="flex flex-col gap-5"
                @submit="onSubmit"
            >
                <UFormField label="Email" name="email">
                    <UInput
                        v-model="state.email"
                        type="email"
                        autocomplete="email"
                        size="xl"
                        class="w-full"
                    />
                </UFormField>

                <UButton
                    type="submit"
                    label="Send reset link"
                    size="xl"
                    :loading="pending"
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
import { forgotPasswordSchema, type ForgotPasswordSchema } from '#shared/schemas/auth'
import type { FormSubmitEvent } from '@nuxt/ui'

definePageMeta({
    layout: 'auth',
    middleware: 'guest'
})

useHead({ title: 'Forgot password' })

const toast = useToast()

const state = reactive({
    email: ''
})

const pending = ref(false)
const sent = ref(false)

async function onSubmit(event: FormSubmitEvent<ForgotPasswordSchema>) {
    pending.value = true

    try {
        await $fetch('/api/auth/forgot-password', {
            method: 'POST',
            body: event.data
        })

        sent.value = true
    } catch (error) {
        toast.add({
            title: 'Could not send the link',
            description: getRequestError(error).message,
            color: 'error',
            icon: 'i-lucide-circle-alert'
        })
    } finally {
        pending.value = false
    }
}
</script>
