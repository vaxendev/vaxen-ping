<template>
    <section class="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div class="my-auto flex flex-col items-center gap-8 pt-4 pb-12">
            <div class="signal flex w-full" aria-hidden="true">
                <span class="mt-1 h-px flex-1 bg-(--ui-border-accented)" />

                <svg
                    viewBox="0 0 140 78"
                    width="140"
                    height="78"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="5"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    class="relative shrink-0 overflow-visible text-red-500"
                >
                    <path d="M0 4.5h35l35 70 35-70h35" />
                </svg>

                <span class="mt-1 h-px flex-1 bg-(--ui-border-accented)" />
            </div>

            <div class="flex flex-col items-center px-4 text-center">
                <h2 class="text-xl font-semibold tracking-tight sm:text-2xl">
                    Add your first endpoint
                </h2>

                <p class="mt-2 mb-6 max-w-[48ch] text-sm sm:max-w-none text-balance text-muted">
                    {{ description }}
                </p>

                <AddEndpointModal />
            </div>
        </div>
    </section>
</template>

<script setup lang="ts">
defineProps<{
    description: string
}>()
</script>

<style scoped>
@media (prefers-reduced-motion: no-preference) {
    .signal {
        animation: trace 900ms linear backwards;
    }
}

@keyframes trace {
    from {
        clip-path: inset(0 100% 0 0);
    }

    30% {
        clip-path: inset(0 calc(50% + 70px) 0 0);
    }

    70% {
        clip-path: inset(0 calc(50% - 70px) 0 0);
    }

    to {
        clip-path: inset(0);
    }
}
</style>
