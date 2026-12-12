<template>
    <UTable
        :data="props.endpoints"
        :columns="columns"
        :ui="{
            thead: 'bg-elevated/50',
            th: 'text-muted font-medium py-2 px-3 first:rounded-tl-lg last:rounded-tr-lg',
            td: 'text-default',
            separator: 'bg-(--ui-border)'
        }"
    >
        <template #url-cell="{ row }">
            <div class="flex items-center gap-3">
                <UIcon
                    name="i-lucide-external-link"
                    class="size-4 text-muted"
                />

                <span class="font-medium">
                    {{ row.original.url }}
                </span>
            </div>
        </template>

        <template #status-cell="{ row }">
            <UBadge
                :color="row.original.status === 'online' ? 'success' : 'error'"
                variant="soft"
                class="capitalize gap-1"
            >
                <span class="size-1.5 rounded-full bg-current"></span>
                {{ row.original.status }}
            </UBadge>
        </template>

        <template #statusCode-cell="{ row }">
            {{ row.original.statusCode ?? '—' }}
        </template>

        <template #responseTime-cell="{ row }">
            {{ row.original.responseTime !== null
                ? `${row.original.responseTime} ms`
                : '—'
            }}
        </template>

        <template #lastCheck-cell="{ row }">
            <span class="text-muted">
                {{ new Date(row.original.lastCheck).toLocaleTimeString('en-GB') }}
            </span>
        </template>

        <template #actions-cell>
            <UButton
                icon="i-lucide-ellipsis-vertical"
                color="neutral"
                variant="ghost"
                disabled
                aria-label="Endpoint actions"
            />
        </template>
    </UTable>
</template>

<script setup lang="ts">
type Endpoint = {
    url: string
    statusCode: number | null
    status: 'online' | 'offline'
    responseTime: number | null
    errorMessage: string | null
    lastCheck: number
}

const props = defineProps<{
    endpoints: Endpoint[]
}>()

import type { TableColumn } from '@nuxt/ui'

const columns: TableColumn<Endpoint>[] = [
    {
        accessorKey: 'url',
        header: 'URL'
    },
    {
        accessorKey: 'status',
        header: 'Status'
    },
    {
        accessorKey: 'statusCode',
        header: 'Code'
    },
    {
        accessorKey: 'responseTime',
        header: 'Response Time'
    },
    {
        id: 'lastCheck',
        header: 'Last Check'
    },
    {
        id: 'actions',
        header: ''
    }
]
</script>