<template>
    <div>
        <p id="sample-monitors-label" class="pb-3 text-sm text-muted">
            Sample data
        </p>

        <ul aria-labelledby="sample-monitors-label" class="divide-y divide-default border-t border-default">
            <li
                v-for="endpoint in sampleEndpoints"
                :key="endpoint.name"
                class="grid gap-x-12 gap-y-5 py-6 md:grid-cols-2 lg:grid-cols-[4fr_3fr_4fr] lg:items-center lg:py-5"
            >
                <div class="flex min-w-0 items-center gap-3 md:col-span-2 lg:col-span-1">
                    <div class="flex size-8 shrink-0 items-center justify-center rounded-md bg-elevated">
                        <UIcon name="i-lucide-globe" class="size-5 text-muted" />
                    </div>

                    <div class="min-w-0 flex-1">
                        <p class="truncate text-sm font-semibold text-highlighted">
                            {{ endpoint.name }}
                        </p>

                        <p class="truncate text-xs text-muted">
                            {{ endpoint.url }}
                        </p>
                    </div>

                    <EndpointStatusBadge :status="endpoint.status" />
                </div>

                <div class="flex min-w-0 items-center justify-between gap-4">
                    <div class="flex shrink-0 flex-col gap-1">
                        <span class="text-sm text-muted">
                            Response time
                        </span>

                        <p class="text-2xl font-semibold tabular-nums text-highlighted">
                            {{ endpoint.responseTime }} ms
                        </p>
                    </div>

                    <div class="h-12 w-1/2">
                        <ResponseTimeSparkline
                            v-if="endpoint.status === 'ONLINE'"
                            :history="endpoint.history"
                            class="h-full"
                        />

                        <div v-else class="flex h-full items-center justify-center">
                            <span class="text-xs text-muted">
                                No response
                            </span>
                        </div>
                    </div>
                </div>

                <UptimeHistory
                    :uptime="endpoint.uptime"
                    :blocks="endpoint.blocks"
                />
            </li>
        </ul>
    </div>
</template>

<script setup lang="ts">
import { sampleEndpoints } from '~/utils/landingSample'
</script>
