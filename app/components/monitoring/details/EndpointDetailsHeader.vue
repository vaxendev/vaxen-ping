<template>
    <UCard>
        <div class="flex items-center gap-3">
            <div class="flex items-center justify-center size-12 shrink-0 rounded-lg bg-elevated">
                <UIcon
                    name="i-lucide-globe"
                    class="size-6 text-muted"
                />
            </div>

            <div class="flex-1 min-w-0">
                <h1 class="text-xl font-semibold truncate">
                    {{ hostname }}
                </h1>

                <NuxtLink
                    :to="url"
                    target="_blank"
                    external
                    rel="noopener noreferrer"
                    class="flex items-center gap-2 text-sm text-muted hover:text-primary"
                >
                    {{ url }}

                    <UIcon
                        name="i-lucide-external-link"
                        class="size-3.5"
                    />
                </NuxtLink>
            </div>

            <UBadge
                :color="status === 'ONLINE' ? 'success' : 'error'"
                variant="soft"
                class="capitalize gap-1"
            >
                <span class="size-1.5 rounded-full bg-current" />
                {{ status }}
            </UBadge>
        </div>

        <USeparator class="my-4" />

        <div class="flex flex-wrap items-center justify-between gap-3 text-sm">
            <div class="flex flex-wrap items-center gap-x-6 gap-y-1">
                <span class="text-muted">
                    Method: <span class="text-default font-medium">{{ method }}</span>
                </span>

                <span class="text-muted">
                    Interval: <span class="text-default font-medium">{{ interval }}s</span>
                </span>

                <span class="text-muted">
                    Timeout: <span class="text-default font-medium">{{ timeout / 1000 }}s</span>
                </span>
            </div>

            <span class="text-muted">
                Last check: {{ lastCheck !== null ? new Date(lastCheck).toLocaleString() : 'Never checked' }}
            </span>
        </div>
    </UCard>
</template>

<script setup lang="ts">
const props = defineProps<{
    url: string
    status: 'ONLINE' | 'OFFLINE' | 'PENDING'
    method: string
    interval: number
    timeout: number
    lastCheck: number | null
}>()

const hostname = computed(() => new URL(props.url).hostname)
</script>