<template>
    <section class="rounded-xl border border-default bg-default">
        <div class="flex flex-wrap items-center justify-between gap-4 p-5">
            <div>
                <h2 class="font-semibold">
                    Recent Checks
                </h2>

                <p class="mt-1 text-sm text-muted">
                    Detailed history of endpoint checks.
                </p>
            </div>

            <select
                v-model="statusFilter"
                class="rounded-md border border-default bg-default px-3 py-2 text-sm outline-none"
            >
                <option value="all">All Status</option>
                <option value="online">Online</option>
                <option value="offline">Offline</option>
            </select>
        </div>

        <div class="overflow-x-auto">
            <table class="w-full whitespace-nowrap text-left text-sm">
                <thead class="border-y border-default bg-elevated/20 text-muted">
                    <tr>
                        <th class="px-5 py-3 font-medium">
                            Timestamp
                        </th>

                        <th class="px-5 py-3 font-medium">
                            Status
                        </th>

                        <th class="px-5 py-3 font-medium">
                            HTTP Code
                        </th>

                        <th class="px-5 py-3 font-medium">
                            Response Time
                        </th>
                    </tr>
                </thead>

                <tbody class="divide-y divide-default">
                    <tr
                        v-for="(check, index) in paginatedChecks"
                        :key="`${check.lastCheck}-${index}`"
                        class="transition-colors hover:bg-elevated/50"
                    >
                        <td class="px-5 py-3 text-muted">
                            {{ formatDate(check.lastCheck) }}
                        </td>

                        <td class="px-5 py-3">
                            <UBadge
                                :color="check.status === 'online' ? 'success' : 'error'"
                                variant="soft"
                            >
                                <span
                                    class="size-1.5 rounded-full"
                                    :class="check.status === 'online'
                                        ? 'bg-green-500'
                                        : 'bg-red-500'"
                                />

                                {{ check.status === 'online' ? 'Online' : 'Offline' }}
                            </UBadge>
                        </td>

                        <td class="px-5 py-3 font-mono">
                            {{ check.statusCode ?? '—' }}
                        </td>

                        <td class="px-5 py-3 tabular-nums">
                            {{ check.responseTime !== null
                                ? `${check.responseTime} ms`
                                : '—' }}
                        </td>
                    </tr>

                    <tr v-if="!paginatedChecks.length">
                        <td colspan="4" class="py-12 text-center">
                            <div class="flex flex-col items-center gap-2">
                                <UIcon 
                                    name="i-lucide-history"
                                    class="size-8 text-muted"
                                />

                                <p class="font-medium">
                                    No checks found
                                </p>

                                <p class="text-xs text-muted">
                                    There are no checks matching your filters.
                                </p>
                            </div>
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-4 border-t border-default p-4">
            <span class="text-xs text-muted">
                Showing {{ startIndex }}-{{ endIndex }}
                of {{ fileredChecks.length }} checks
            </span>

            <div class="flex items-center gap-4">
                <select 
                    v-model.number="pageSize"
                    class="rounded-md border border-default bg-default px-2 py-1.5 text-xs outline-none"
                >
                    <option :value="10">10 per page</option>
                    <option :value="25">25 per page</option>
                    <option :value="50">50 per page</option>
                </select>

                <div class="flex items-center gap-2">
                    <UButton
                        icon="i-lucide-chevron-left"
                        color="neutral"
                        variant="outline"
                        size="sm"
                        :disabled="page <= 1"
                        aria-label="Previous page"
                        @click="page--"
                    />

                    <span class="text-xs tabular-nums text-muted">
                        {{ page }} / {{ totalPages }}
                    </span>

                    <UButton
                        icon="i-lucide-chevron-right"
                        color="neutral"
                        variant="outline"
                        size="sm"
                        :disabled="page >= totalPages"
                        aria-label="Next page"
                        @click="page++"
                    />
                </div>
            </div>
        </div>
    </section>
</template>

<script setup lang="ts">
type EndpointCheck = {
    status: 'online' | 'offline'
    responseTime: number | null
    lastCheck: number
    statusCode?: number | null
}

const props = defineProps<{
    checks: EndpointCheck[]
}>()

const statusFilter = ref<'all' | 'online' | 'offline'>('all')
const page = ref(1)
const pageSize = ref(10)

const fileredChecks = computed(() => {
    return props.checks
        .filter(check => 
            statusFilter.value === 'all' ||
            check.status === statusFilter.value
        )
        .sort((a, b) => b.lastCheck - a.lastCheck)
})

const totalPages = computed(() => 
    Math.max(1, Math.ceil(fileredChecks.value.length / pageSize.value))
)

const paginatedChecks = computed(() => {
    const start = (page.value - 1) * pageSize.value

    return fileredChecks.value.slice(
        start,
        start + pageSize.value
    )
})

const startIndex = computed(() => 
    fileredChecks.value.length
        ? (page.value - 1) * pageSize.value + 1
        : 0
)

const endIndex = computed(() => 
    Math.min(
        page.value * pageSize.value,
        fileredChecks.value.length
    )
)

watch([statusFilter, pageSize], () => {
    page.value = 1
})

watch(totalPages, value => {
    page.value = Math.min(page.value, value)
})

const formatDate = (timestamp: number) => 
    new Date(timestamp).toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
    })
</script>