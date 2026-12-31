<template>
    <div
        v-if="selectedCount > 0 && selectable && mode === 'endpoints'"
        class="flex flex-wrap items-center justify-between gap-3 mb-3"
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
                :disabled="bulkLoading"
                @click="handleBulkUpdate(false)"
            />

            <UButton
                label="Pause"
                icon="i-lucide-pause"
                color="neutral"
                variant="outline"
                class="cursor-pointer"
                :disabled="bulkLoading"
                @click="handleBulkUpdate(true)"
            />

            <UButton
                label="Delete"
                icon="i-lucide-trash-2"
                color="error"
                variant="outline"
                class="cursor-pointer"
                :disabled="bulkLoading"
                @click="bulkDeleteModalOpen = true"
            />

            <UButton
                icon="i-lucide-x"
                color="neutral"
                variant="ghost"
                aria-label="Clear selection"
                class="cursor-pointer"
                :disabled="bulkLoading"
                @click="rowSelection = {}"
            />
        </div>
    </div>

    <UTable
        v-model:row-selection="rowSelection"
        :data="data"
        :columns="tableColumns"
        :sticky="selectable || mode === 'logs'"
        class="min-h-0 flex-1"
        :get-row-id="(row: MonitorRecord) => row.id"
        :ui="{
            thead: 'bg-elevated',
            th: 'text-muted font-medium py-2 px-3 first:rounded-tl-lg last:rounded-tr-lg',
            td: 'text-default',
            separator: 'bg-(--ui-border)'
        }"
    >
        <template #empty>
            <slot name="empty" />
        </template>

        <template #name-cell="{ row }">
            <div :class="['sm:max-w-xs 2xl:max-w-sm', mode === 'logs' ? 'max-w-28' : 'max-w-44']">
                <NuxtLink
                    v-if="mode === 'endpoints'"
                    :to="`/monitoring/${row.original.id}`"
                    :title="row.original.name"
                    class="block truncate font-medium text-highlighted transition-colors hover:text-primary"
                >
                    {{ row.original.name }}
                </NuxtLink>

                <p
                    v-else
                    :title="row.original.name"
                    class="truncate font-medium text-highlighted"
                >
                    {{ row.original.name }}
                </p>

                <a
                    :href="row.original.url"
                    :title="row.original.url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="block truncate text-xs text-muted transition-colors hover:text-primary"
                >
                    {{ row.original.url }}
                </a>
            </div>
        </template>

        <template #status-cell="{ row }">
            <EndpointStatusBadge :status="getDisplayStatus(row.original)" />

            <p
                v-if="row.original.errorMessage"
                :title="row.original.errorMessage"
                class="mt-1 line-clamp-3 w-32 whitespace-normal text-xs text-muted sm:w-56"
            >
                {{ row.original.errorMessage }}
            </p>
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
                {{ row.original.lastCheck !== null
                    ? new Date(row.original.lastCheck).toLocaleTimeString('en-GB')
                    : '—'
                }}
            </span>
        </template>

        <template #actions-cell="{ row }">
            <UDropdownMenu
                :items="getMenuItems(row.original, {
                    onEdit: () => openEditModal(row.original),
                    onDelete: () => openDeleteModal(row.original)
                })"
                :content="{ align: 'end' }"
                :ui="{
                    content: 'w-56 rounded-lg p-1',
                    item: 'gap-3 px-3 py-2 cursor-pointer',
                    itemLeadingIcon: 'size-4'
                }"
            >
                <UButton
                    icon="i-lucide-ellipsis-vertical"
                    color="neutral"
                    variant="ghost"
                    class="cursor-pointer"
                    :aria-label="`Actions for ${row.original.name}`"
                />
            </UDropdownMenu>
        </template>
    </UTable>

    <EditEndpointModal
        v-model:open="editModalOpen"
        :endpoint-id="selectedEndpoint?.id ?? null"
    />

    <DeleteEndpointModal
        v-model:open="deleteModalOpen"
        :endpoint="selectedEndpoint"
    />

    <UModal
        v-model:open="bulkDeleteModalOpen"
        title="Delete endpoints"
        :description="`Delete ${selectedCount} selected endpoints?`"
    >
        <template #body>
            <p class="text-sm text-muted">
                The selected endpoints and their check history
                will be permanently deleted. This action cannot be undone.
            </p>
        </template>

        <template #footer>
            <div class="flex w-full justify-end gap-3">
                <UButton
                    label="Cancel"
                    color="neutral"
                    variant="outline"
                    :disabled="bulkLoading"
                    class="cursor-pointer"
                    @click="bulkDeleteModalOpen = false"
                />

                <UButton
                    :label="`Delete ${selectedCount} endpoints`"
                    icon="i-lucide-trash-2"
                    color="error"
                    :loading="bulkLoading"
                    :disabled="!selectedCount"
                    class="cursor-pointer"
                    @click="handleBulkDelete"
                />
            </div>
        </template>
    </UModal>
</template>

<script setup lang="ts">
import { h, resolveComponent } from 'vue'
import type { TableColumn } from '@nuxt/ui'

type MonitorRecord = {
    id: string
    name: string
    url: string
    status: 'ONLINE' | 'OFFLINE' | 'PENDING'
    statusCode: number | null
    responseTime: number | null
    lastCheck: number | null
    errorMessage?: string | null
    isPaused?: boolean
}

const props = withDefaults(defineProps<{
    data: MonitorRecord[]
    selectable?: boolean
    mode?: 'endpoints' | 'logs'
}>(), {
    data: () => [],
    selectable: false,
    mode: 'endpoints'
})

const { getMenuItems, bulkUpdateEndpoints, bulkDeleteEndpoints } = useEndpointActions()

const editModalOpen = ref(false)
const deleteModalOpen = ref(false)
const bulkDeleteModalOpen = ref(false)
const bulkLoading = ref(false)

const selectedEndpoint = ref<MonitorRecord | null>(null)

const rowSelection = ref<Record<string, boolean>>({})

const selectedIds = computed(() =>
    Object.entries(rowSelection.value)
        .filter(([, selected]) => selected)
        .map(([id]) => id)
)

const selectedCount = computed(() => selectedIds.value.length)

const openEditModal = (endpoint: MonitorRecord) => {
    selectedEndpoint.value = endpoint
    editModalOpen.value = true
}

const openDeleteModal = (endpoint: MonitorRecord) => {
    selectedEndpoint.value = endpoint
    deleteModalOpen.value = true
}

const selectOnly = (ids: string[]) => {
    rowSelection.value = Object.fromEntries(ids.map(id => [id, true]))
}

const handleBulkUpdate = async (isPaused: boolean) => {
    if (
        props.mode !== 'endpoints' ||
        !selectedIds.value.length ||
        bulkLoading.value
    ) return

    bulkLoading.value = true

    try {
        selectOnly(await bulkUpdateEndpoints(selectedIds.value, isPaused))
    } finally {
        bulkLoading.value = false
    }
}

const handleBulkDelete = async () => {
    if (
        props.mode !== 'endpoints' ||
        !selectedIds.value.length ||
        bulkLoading.value
    ) return

    bulkLoading.value = true

    try {
        const failedIds = await bulkDeleteEndpoints(selectedIds.value)

        selectOnly(failedIds)
        bulkDeleteModalOpen.value = failedIds.length > 0
    } finally {
        bulkLoading.value = false
    }
}

const columns: TableColumn<MonitorRecord>[] = [
    {
        accessorKey: 'name',
        header: 'Endpoint'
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
        header: () => h('span', { class: 'sr-only' }, 'Actions')
    }
]

const UCheckbox = resolveComponent('UCheckbox')

const selectColumn: TableColumn<MonitorRecord> = {
    id: 'select',

    header: ({ table }) => h(UCheckbox, {
        modelValue: table.getIsSomePageRowsSelected()
            ? 'indeterminate'
            : table.getIsAllPageRowsSelected(),

        disabled: bulkLoading.value,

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

        disabled: bulkLoading.value,

        'onUpdate:modelValue': (value: boolean | 'indeterminate') => {
            row.toggleSelected(value === true)
        },

        ui: {
            base: 'rounded-sm cursor-pointer'
        },

        'aria-label': `Select ${row.original.name}`
    })
}

const tableColumns = computed(() => {
    const visibleColumns = props.mode === 'logs'
        ? columns
            .filter(column => column.id !== 'actions')
            .map(column => column.id === 'lastCheck' ? { ...column, header: 'Time' } : column)
        : columns

    return props.selectable && props.mode === 'endpoints'
        ? [selectColumn, ...visibleColumns]
        : visibleColumns
})
</script>