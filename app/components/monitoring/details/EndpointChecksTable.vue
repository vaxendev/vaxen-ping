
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

        <AppPagination
            v-model:page="page"
            v-model:page-size="pageSize"
            :total="filteredChecks.length"
            label="checks"
        />
    </section>
</template>

<script setup lang="ts">
import AppPagination from '~/components/shared/TablePagination.vue'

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

const filteredChecks = computed(() => {
    return props.checks
        .filter(check =>
            statusFilter.value === 'all' ||
            check.status === statusFilter.value
        )
        .sort((a, b) => b.lastCheck - a.lastCheck)
})

const paginatedChecks = computed(() => {
    const start = (page.value - 1) * pageSize.value

    return filteredChecks.value.slice(
        start,
        start + pageSize.value
    )
})

watch(statusFilter, () => {
    page.value = 1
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
