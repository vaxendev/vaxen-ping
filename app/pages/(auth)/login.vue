<template>
    <UCard class="w-full max-w-md" :ui="{ root: 'rounded-md', body: 'p-6 sm:p-8' }">
        <div class="flex flex-col gap-8">
            <div class="flex flex-col items-center">
                <h1 class="text-3xl font-semibold">
                    Welcome back
                </h1>

                <p class="mt-2 text-sm text-muted">
                    Log in to your account to continue.
                </p>
            </div>

            <UForm 
                :schema="loginSchema"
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

                <UFormField label="Password" name="password">
                    <PasswordInput
                        v-model="state.password"
                        autocomplete="current-password"
                        size="xl"
                        class="w-full"
                    />
                </UFormField>

                <div class="flex items-center justify-between">
                    <UCheckbox
                        v-model="state.rememberMe"
                        label="Remember me"
                        :ui="{ base: 'outline-primary outline-offset-2 focus-visible:outline-2' }"
                    />

                    <NuxtLink 
                        to="/forgot-password"
                        class="text-sm text-primary hover:underline rounded-sm outline-primary outline-offset-2 focus-visible:outline-2"
                    >
                        Forgot password?
                    </NuxtLink>
                </div>

                <UButton
                    type="submit"
                    label="Log in"
                    size="xl"
                    :loading="pending"
                    block
                    class="cursor-pointer bg-red-600 hover:bg-red-700 active:bg-red-700 disabled:bg-red-600 aria-disabled:bg-red-600 dark:bg-red-600 dark:hover:bg-red-700 font-semibold text-white outline-primary outline-offset-2 focus-visible:outline-2"
                />

                <p v-if="registrationEnabled" class="text-center text-sm text-muted">
                    Don't have an account?

                    <NuxtLink
                        to="/register"
                        class="font-medium text-primary hover:underline rounded-sm outline-primary outline-offset-2 focus-visible:outline-2"
                    >
                        Register
                    </NuxtLink>
                </p>
            </UForm>
        </div>
    </UCard>
</template>

<script setup lang="ts">
import { useToast } from '#imports'
import { loginSchema, type LoginSchema } from '#shared/schemas/auth'
import { isRegistrationEnabled } from '#shared/utils/registration'
import type { FormSubmitEvent } from '@nuxt/ui'

definePageMeta({
    layout: 'auth',
    middleware: 'guest'
})

useHead({ title: 'Log in' })

const registrationEnabled = isRegistrationEnabled(useRuntimeConfig().public.registrationEnabled)

const { login, pending, isAuthenticated } = useAuth()

const toast = useToast()

const state = reactive({
    username: '',
    password: '',
    rememberMe: false
})

async function onSubmit(event: FormSubmitEvent<LoginSchema>) {
    try {
        await login(event.data)

        if (isAuthenticated.value) {
            await navigateTo('/dashboard')
        } else {
            toast.add({
                title: 'Login failed',
                description: 'Unable to establish a session',
                color: 'error',
                icon: 'i-lucide-circle-alert'
            })
        }
    } catch (error) {
        const err = error as {
            data?: { statusMessage?: string }
        }

        toast.add({
            title: 'Login failed',
            description: err.data?.statusMessage || 'Something went wrong',
            color: 'error',
            icon: 'i-lucide-circle-alert'
        })
    }
}
</script>