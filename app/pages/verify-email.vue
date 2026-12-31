<template>
    <UCard class="w-full max-w-md" :ui="{ root: 'rounded-md', body: 'p-6 sm:p-8' }">
        <div class="flex flex-col gap-8">
            <div class="flex flex-col items-center text-center" role="status">
                <h1 class="text-3xl font-semibold">
                    {{ content.title }}
                </h1>

                <p class="mt-2 text-sm text-muted">
                    {{ content.text }}
                </p>
            </div>

            <UButton
                v-if="status === 'failed'"
                label="Try again"
                size="xl"
                block
                class="cursor-pointer bg-red-600 hover:bg-red-700 active:bg-red-700 disabled:bg-red-600 aria-disabled:bg-red-600 dark:bg-red-600 dark:hover:bg-red-700 font-semibold text-white outline-primary outline-offset-2 focus-visible:outline-2"
                @click="verify"
            />

            <UButton
                v-else
                :to="target.to"
                :label="target.label"
                size="xl"
                :loading="status === 'checking'"
                block
                class="bg-red-600 hover:bg-red-700 active:bg-red-700 disabled:bg-red-600 aria-disabled:bg-red-600 dark:bg-red-600 dark:hover:bg-red-700 font-semibold text-white outline-primary outline-offset-2 focus-visible:outline-2"
            />
        </div>
    </UCard>
</template>

<script setup lang="ts">
definePageMeta({
    layout: 'auth',
    // Otherwise the router looks for the fragment on the page and logs it in development
    scrollToTop: false
})

useHead({ title: 'Verify email' })

const { user, isAuthenticated, fetchSession } = useAuth()

const status = ref<'checking' | 'verified' | 'invalid' | 'failed'>('checking')
const failure = ref('')

let token: string | null = null

const content = computed(() => {
    if (status.value === 'checking') {
        return { title: 'Verify email', text: 'Checking your link...' }
    }

    if (status.value === 'verified') {
        return { title: 'Email verified', text: 'Your email address is confirmed.' }
    }

    if (status.value === 'failed') {
        return { title: 'Could not verify', text: failure.value }
    }

    if (user.value?.emailVerifiedAt) {
        return { title: 'Link not valid', text: 'Your email address is already verified.' }
    }

    return {
        title: 'Link not valid',
        text: isAuthenticated.value
            ? 'This link is incomplete, expired or already used. You can send a new one from your account.'
            : 'This link is incomplete, expired or already used. Log in to send a new one.'
    }
})

const target = computed(() => {
    if (!isAuthenticated.value) return { to: '/login', label: 'Log in' }

    return status.value === 'invalid' && !user.value?.emailVerifiedAt
        ? { to: '/account', label: 'Go to my account' }
        : { to: '/dashboard', label: 'Go to dashboard' }
})

async function verify() {
    status.value = 'checking'

    let result: 'verified' | 'invalid' = 'invalid'

    if (token) {
        try {
            await $fetch('/api/auth/verify-email', {
                method: 'POST',
                body: { token }
            })

            result = 'verified'
        } catch (error) {
            const { statusCode, message } = getRequestError(error)

            if (statusCode !== 400) {
                failure.value = message
                status.value = 'failed'

                return
            }
        }
    }

    await fetchSession().catch(() => {})
    status.value = result
}

onMounted(() => {
    token = takeLinkToken()

    return verify()
})
</script>
