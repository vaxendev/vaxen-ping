<template>
    <section aria-labelledby="webhook-deliveries">
        <h3 id="webhook-deliveries" class="text-sm font-medium">
            Recent Deliveries
        </h3>

        <div
            v-if="error && !data"
            class="mt-2 flex flex-wrap items-center justify-between gap-3 text-sm"
            role="alert"
        >
            Could not load the deliveries.

            <UButton
                label="Try again"
                color="neutral"
                variant="outline"
                size="sm"
                class="cursor-pointer"
                :loading="status === 'pending'"
                @click="refresh()"
            />
        </div>

        <USkeleton v-else-if="!data" class="mt-3 h-10 w-full" aria-busy="true" />

        <p v-else-if="!data.length" class="mt-1 text-sm text-muted">
            No notifications sent yet.
        </p>

        <ul v-else class="mt-1 divide-y divide-default">
            <li
                v-for="item in data"
                :key="item.id"
                class="flex items-start justify-between gap-4 py-2.5 text-sm last:pb-0"
            >
                <div class="min-w-0">
                    <p class="truncate font-medium" :title="item.endpointName">
                        {{ item.endpointName }}
                    </p>

                    <p class="text-muted">
                        {{ events[item.event] }},
                        <NuxtTime
                            :datetime="item.createdAt"
                            locale="en-GB"
                            day="numeric"
                            month="short"
                            hour="2-digit"
                            minute="2-digit"
                        />
                    </p>

                    <p v-if="item.errorMessage && item.status !== 'DELIVERED'" class="text-muted wrap-anywhere">
                        {{ item.errorMessage }}
                    </p>
                </div>

                <span class="flex shrink-0 items-center gap-1.5">
                    <UIcon
                        :name="statuses[item.status].icon"
                        :class="['size-4', statuses[item.status].color]"
                    />
                    {{ statuses[item.status].label }}
                </span>
            </li>
        </ul>
    </section>
</template>

<script setup lang="ts">
import type { FetchResult } from '#app'

const events = {
    ENDPOINT_OFFLINE: 'Offline',
    ENDPOINT_RECOVERED: 'Recovered',
    ENDPOINT_SLOW: 'Slow'
}

const statuses = {
    PENDING: { label: 'Pending', icon: 'i-lucide-clock', color: 'text-muted' },
    DELIVERED: { label: 'Delivered', icon: 'i-lucide-circle-check', color: 'text-success' },
    FAILED: { label: 'Failed', icon: 'i-lucide-circle-x', color: 'text-error' }
}

const { user, redirectIfSignedOut } = useAuth()

// useFetch falls back to default() on an error, so this keeps the list after a failed poll
const lastResponse = shallowRef<FetchResult<'/api/settings/webhook/deliveries', 'get'>>()

const { data, status, error, refresh } = useFetch('/api/settings/webhook/deliveries', {
    key: computed(() => `webhook-deliveries:${user.value?.id ?? 'guest'}`),
    cache: 'no-store',
    transform: (response) => {
        lastResponse.value = response

        return response
    },
    default: () => lastResponse.value
})

// Server-rendered data arrives without a transform call in the browser
lastResponse.value ??= data.value

watch(error, error => error && redirectIfSignedOut(error))

usePolling(refresh)

defineExpose({ refresh })
</script>
