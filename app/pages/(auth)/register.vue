<template>
    <UCard class="w-full max-w-md" :ui="{ body: 'p-6 sm:p-8' }">
        <div class="flex flex-col gap-8">
            <div class="flex flex-col items-center">
                <h1 class="text-3xl font-bold">
                    Create Account
                </h1>

                <p class="mt-2 text-sm text-muted">
                    Get started with API Monitor.
                </p>
            </div>

            <UForm
                :schema="registerSchema"
                :state="state"
                class="flex flex-col gap-5"
                @submit="onSubmit"
            >
                <UFormField label="Username" name="username">
                    <UInput
                        v-model="state.username"
                        autocomplete="username"
                        type="text"
                        size="xl"
                        class="w-full"
                    />
                </UFormField>

                <UFormField label="Email" name="email">
                    <UInput
                        v-model="state.email"
                        autocomplete="email"
                        type="email"
                        size="xl"
                        class="w-full"
                    />
                </UFormField>

                <UFormField label="Password" name="password">
                    <PasswordInput
                        v-model="state.password"
                        autocomplete="new-password"
                        size="xl"
                        class="w-full"
                    />
                </UFormField>

                <UFormField label="Confirm Password" name="confirmPassword">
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
                    label="Create account"
                    size="xl"
                    :loading="pending"
                    block
                    class="cursor-pointer bg-red-500 hover:bg-red-600 font-semibold text-white"
                />

                <p class="text-center text-sm text-muted">
                    Already have an account?

                    <NuxtLink
                        to="/login"
                        class="font-medium text-primary hover:underline"
                    >
                        Sign in
                    </NuxtLink>
                </p>
            </UForm>
        </div>
    </UCard>
</template>

<script setup lang="ts">
import { registerSchema, type RegisterSchema } from '#shared/schemas/auth'
import type { FormSubmitEvent } from '@nuxt/ui'

definePageMeta({
    layout: 'auth',
    middleware: 'guest'
})

useHead({ title: 'Create account' })

const { register, pending } = useAuth()

const toast = useToast()

const state = reactive({
    username: '',
    email: '',
    password: '',
    confirmPassword: ''
})

async function onSubmit(event: FormSubmitEvent<RegisterSchema>) {
    try {
        await register(event.data)

        toast.add({
            title: 'Account created',
            description: 'Your account has been created successfully',
            color: 'success',
            icon: 'i-lucide-circle-check'
        })

        await navigateTo('/login')
    } catch (error) {
        const err = error as {
            data?: { statusMessage?: string }
        }

        toast.add({
            title: 'Registration failed',
            description: err.data?.statusMessage || 'Something went wrong',
            color: 'error',
            icon: 'i-lucide-circle-alert'
        })
    }
}
</script>