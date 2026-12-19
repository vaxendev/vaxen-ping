<template>
    <UCard class="w-full max-w-md" :ui="{ body: 'p-8 sm:p-8' }">
        <div class="flex flex-col gap-8">
            <div class="flex flex-col items-center">
                <h1 class="text-3xl font-bold">
                    Welcome back
                </h1>

                <p class="mt-2 text-sm text-muted">
                    Sign in to your account to continue.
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
                        type="text"
                        size="xl"
                        class="w-full"
                    />
                </UFormField>

                <UFormField label="Password" name="password">
                    <UInput
                        v-model="state.password"
                        :type="showPassword ? 'text' : 'password'"
                        size="xl"
                        class="w-full"
                    >
                        <template #trailing>
                            <UButton
                                type="button"
                                :aria-label="showPassword ? 'Hide password' : 'Show password'"
                                :icon="showPassword ? 'i-lucide-eye-off' : 'i-lucide-eye'"
                                color="neutral"
                                variant="ghost"
                                size="sm"
                                class="cursor-pointer"
                                @click="showPassword = !showPassword"
                            />
                        </template>
                    </UInput>
                </UFormField>

                <div class="flex items-center justify-between">
                    <UCheckbox v-model="state.rememberMe" label="Remember me" />

                    <NuxtLink 
                        to="/forgot-password"
                        class="text-sm text-primary hover:underline"
                    >
                        Forgot password?
                    </NuxtLink>
                </div>

                <UButton
                    type="submit"
                    label="Sign in"
                    size="xl"
                    block
                    class="cursor-pointer bg-red-500 hover:bg-red-600 font-semibold text-white"
                />

                <p class="text-center text-sm text-muted">
                    Don't have an account?

                    <NuxtLink
                        to="/register"
                        class="font-medium text-primary hover:underline"
                    >
                        Create account
                    </NuxtLink>
                </p>
            </UForm>
        </div>
    </UCard>
</template>

<script setup lang="ts">
import { loginSchema, type LoginSchema } from '#shared/schemas/auth'
import type { FormSubmitEvent } from '@nuxt/ui'

definePageMeta({
    layout: 'auth',
    middleware: 'guest'
})

const showPassword = ref(false)

const state = reactive({
    username: '',
    password: '',
    rememberMe: false
})

async function onSubmit(event: FormSubmitEvent<LoginSchema>) {
    const e = event.data
    console.log(`Username: ${e.username}\nPassword: ${e.password}\nRemember me: ${e.rememberMe}`);
}
</script>