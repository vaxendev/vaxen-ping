<template>
    <UCard
        class="flex min-w-0 flex-col"
        :ui="{ body: 'flex flex-1 flex-col justify-between gap-1 px-3 py-2 sm:px-3 sm:py-2 lg:[@media(max-height:719px)]:gap-0.5 lg:[@media(max-height:719px)]:py-1 [@media(min-height:960px)]:gap-4 [@media(min-height:960px)]:p-4' }"
    >
        <div class="flex items-center gap-2 sm:gap-3">
            <div class="flex shrink-0 items-center justify-center size-8 rounded-lg bg-elevated [@media(min-height:960px)]:size-10">
                <UIcon name="i-lucide-globe" class="size-5 text-muted" />
            </div>

            <div class="flex-1 min-w-0">
                <h3 class="text-sm font-semibold truncate">
                    {{ hostname }}
                </h3>

                <p class="text-xs text-muted truncate">
                    {{ url }}
                </p>
            </div>

            <UBadge
                :color="status === 'online' ? 'success' : 'error'"
                variant="soft"
                class="capitalize gap-1"
            >
                <span class="size-1.5 rounded-full bg-current" />
                {{ status }}
            </UBadge>

            <UButton
                icon="i-lucide-ellipsis-vertical"
                color="neutral"
                variant="ghost"
                aria-label="Endpoint actions"
                class="cursor-pointer"
            />
        </div>

        <USeparator />

        <div class="flex items-center justify-between gap-2 sm:gap-3">
            <div class="flex flex-col gap-1">
                <span class="text-sm/4 text-muted">
                    Response Time
                </span>
    
                <p class="text-2xl/6 font-semibold">
                    {{ responseTime !== null ? `${responseTime} ms` : '-' }}
                </p>
            </div>

            <div class="h-11 w-1/2 [&>div]:h-full [@media(min-height:960px)]:h-16">
                <ResponseTimeSparkline
                    v-if="status === 'online'"
                    :history="history"
                />

                <div v-else class="flex items-center justify-center">
                    <span class="text-xs text-muted">No response</span>
                </div>
            </div>
        </div>

        <USeparator />

        <UptimeHistory
            :url="url"
            class="lg:[@media(max-height:719px)]:[row-gap:0.25rem]"
        />

        <USeparator />

        <div class="flex items-center justify-between gap-3">
            <div class="flex items-center gap-2 text-xs text-muted">
                <UIcon name="i-lucide-clock" class="size-4" />

                <span>
                    {{ checking ? 'Checking...' : `Next check in ${nextCheckIn}s` }}
                </span>
            </div>

            <UButton
                label="View details"
                trailing-icon="i-lucide-arrow-right"
                color="neutral"
                variant="ghost"
                size="sm"
                class="cursor-pointer"
                :to="`/monitoring/${hostname}`"
            />
        </div>
    </UCard>
</template>

<script setup lang="ts">
import ResponseTimeSparkline from './ResponseTimeSparkline.vue';

const props = defineProps<{
    url: string
    status: 'online' | 'offline'
    responseTime: number | null
    history: number[]
    nextCheckIn: number
    checking: boolean
}>()

const hostname = computed(() => {
    return new URL(props.url).hostname
})
</script>
