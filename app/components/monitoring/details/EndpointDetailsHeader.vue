<template>
    <UCard>
        <div class="flex flex-wrap items-center gap-3">
            <div class="hidden items-center justify-center size-12 shrink-0 rounded-lg bg-elevated sm:flex">
                <UIcon
                    name="i-lucide-globe"
                    class="size-6 text-muted"
                />
            </div>

            <div class="min-w-0 grow basis-full sm:basis-0">
                <h2 class="text-xl font-semibold truncate" :title="name">
                    {{ name }}
                </h2>

                <a
                    :href="url"
                    :title="url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="flex w-fit max-w-full items-center gap-2 text-sm text-muted hover:text-primary"
                >
                    <span class="truncate">{{ url }}</span>

                    <UIcon
                        name="i-lucide-external-link"
                        class="size-3.5 shrink-0"
                    />
                </a>
            </div>

            <EndpointStatusBadge :status="getDisplayStatus(props)" />

            <UButton
                label="Edit"
                icon="i-lucide-pencil"
                color="neutral"
                variant="outline"
                class="ml-auto cursor-pointer sm:ml-0"
                @click="emit('edit')"
            />
        </div>

        <USeparator class="my-4" />

        <div class="flex flex-wrap items-center justify-between gap-3 text-sm">
            <div class="flex flex-wrap items-center gap-x-6 gap-y-1">
                <span class="text-muted">
                    Method: <span class="text-default font-medium">{{ method }}</span>
                </span>

                <span class="text-muted">
                    Interval: <span class="text-default font-medium">{{ formatDuration(interval) }}</span>
                </span>

                <span class="text-muted">
                    Timeout: <span class="text-default font-medium">{{ formatTimeout(timeout) }}</span>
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
    name: string
    url: string
    isPaused: boolean
    status: 'ONLINE' | 'OFFLINE' | 'PENDING'
    method: string
    interval: number
    timeout: number
    lastCheck: number | null
}>()

const emit = defineEmits<{
    edit: []
}>()
</script>
