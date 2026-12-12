<template>
    <div
        v-if="selectedCount > 0 && selectable"
        class="flex items-center justify-between gap-3 mb-3"
    >
        <span class="text-sm font-medium text-muted">
            {{ selectedCount }} selected
        </span>

        <div class="flex items-center gap-2">
            <UButton
                label="Resume"
                icon="i-lucide-play"
                color="neutral"
                variant="outline"
                class="cursor-pointer"
            />

            <UButton
                label="Pause"
                icon="i-lucide-pause"
                color="neutral"
                variant="outline"
                class="cursor-pointer"
            />

            <UButton
                label="Delete"
                icon="i-lucide-trash-2"
                color="error"
                variant="outline"
                class="cursor-pointer"
            />

            <UButton
                icon="i-lucide-x"
                color="neutral"
                variant="ghost"
                aria-label="Clear selection"
                class="cursor-pointer"
                @click="rowSelection = {}"
            />
        </div>
    </div>
    <UTable
        v-model:row-selection="rowSelection"
        :data="endpoints"
        :columns="tableColumns"
        :get-row-id="row => row.url" 
        :ui="{
            thead: 'bg-elevated/50',
            th: 'text-muted font-medium py-2 px-3 first:rounded-tl-lg last:rounded-tr-lg',
            td: 'text-default',
            separator: 'bg-(--ui-border)'
        }"
    >
        <template #url-cell="{ row }">
            <NuxtLink
                :to="row.original.url"
                target="_blank"
                rel="noopener noreferrer"
                external
                class="flex items-center gap-3 hover:text-primary transition-colors"
            >
                <UIcon
                    name="i-lucide-external-link"
                    class="size-4 text-muted"
                />

                <span class="font-medium">
                    {{ row.original.url }}
                </span>
            </NuxtLink>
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
    selectable?: boolean
}>()

import type { TableColumn } from '@nuxt/ui'

import { h, resolveComponent } from 'vue'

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

const UCheckbox = resolveComponent('UCheckbox')

const rowSelection = ref<Record<string, boolean>>({})

const selectedCount = computed(() => {
    return Object.values(rowSelection.value)
        .filter(value => value === true).length
})

const selectColumn: TableColumn<Endpoint> = {
    id: 'select',

    header: ({ table }) => h(UCheckbox, {
        modelValue: table.getIsSomePageRowsSelected()
            ? 'indeterminate'
            : table.getIsAllPageRowsSelected(),

        'onUpdate:modelValue': (value: boolean | 'indeterminate') => {
            table.toggleAllPageRowsSelected(value === true)
        },

        ui: {
            base: 'rounded-sm cursor-pointer'
        },

        'aria-label': 'Select all endpoints'
    }),

    cell: ({ row }) => h(UCheckbox, {
        modelValue: row.getIsSelected(),

        'onUpdate:modelValue': (value: boolean | 'indeterminate') => {
            row.toggleSelected(value === true)
        },

        ui: {
            base: 'rounded-sm cursor-pointer'
        },

        'aria-label': 'Select endpoint'
    })
}

const tableColumns = computed(() => {
    return props.selectable
        ? [selectColumn, ...columns]
        : columns
})
</script>