<template>
    <UApp>
        <main class="flex h-dvh flex-col items-center justify-center gap-6 overflow-y-auto px-4 py-6 text-center">
            <div>
                <h1 class="text-3xl font-semibold tracking-tight">
                    {{ content.title }}
                </h1>

                <p class="mt-2 text-sm text-muted">
                    {{ content.text }}
                </p>
            </div>

            <UButton
                to="/"
                label="Go to the home page"
                color="neutral"
                variant="outline"
                size="lg"
                @click.prevent="clearError({ redirect: '/' })"
            />
        </main>
    </UApp>
</template>

<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{
    error: NuxtError
}>()

const content = computed(() => props.error.statusCode === 404
    ? { title: 'Page not found', text: 'There is no page at this address.' }
    : { title: 'Something went wrong', text: 'The page could not be loaded. Please try again in a moment.' }
)

useHead({
    title: () => `${content.value.title} - API Monitor`
})
</script>
