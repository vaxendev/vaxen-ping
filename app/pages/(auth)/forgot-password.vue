<template>
    <UCard class="w-full max-w-md" :ui="{ body: 'p-8 sm:p-8' }">
        <div class="flex flex-col gap-8">
            <div class="flex flex-col items-center text-center">
                <h1 class="text-3xl font-bold">
                    Forgot password?
                </h1>

                <p class="mt-2 text-sm text-muted">
                    Enter your email address and we'll send you a
                    <br /> 
                    password reset link.
                </p>
            </div>

            <UForm
                :schema="forgotPasswordSchema"
                class="flex flex-col gap-4"
                @submit="onSubmit"
            >
                <UFormField label="Email" name="Username">
                    <UInput
                        v-model="email"
                        type="email"
                        size="xl"
                        class="w-full"
                    />
                </UFormField>
    
                <UButton
                    type="submit"
                    label="Send reset link"
                    size="xl"
                    block
                    class="cursor-pointer bg-red-500 hover:bg-red-600 font-semibold text-white"
                />
    
                <NuxtLink
                    to="/login"
                    class="flex items-center justify-center gap-2 text-sm text-muted hover:text-highlighted transition-colors"
                >
                    <UIcon name="i-lucide-arrow-left" class="size-4" />
                    Back to sign in
                </NuxtLink>
            </UForm>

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

const email = ref('')

async function onSubmit(event: FormSubmitEvent<ForgotPasswordSchema>) {
    const e = event.data
    console.log(`Email: ${e.email}`);
}
</script>