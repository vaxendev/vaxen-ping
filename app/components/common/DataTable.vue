<template>
    <div
        v-if="selectedCount > 0 && selectable && mode === 'endpoints'"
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
        :sticky="mode === 'logs'"
        :class="mode === 'logs' ? 'h-full overflow-auto' : ''"
        :get-row-id="(row: MonitorRecord) => row.id"
        :ui="{
            thead: 'bg-elevated',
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
                :color="row.original.isPaused
                    ? 'neutral'
                    : row.original.status === 'ONLINE'
                        ? 'success'
                        : row.original.status === 'OFFLINE'
                            ? 'error'
                            : 'warning'"
                variant="soft"
                class="gap-1"
            >
                <span class="size-1.5 rounded-full bg-current" />

                {{ row.original.isPaused
                    ? 'Paused'
                    : row.original.status === 'ONLINE'
                        ? 'Online'
                        : row.original.status === 'OFFLINE'
                            ? 'Offline'
                            : 'Pending'
                }}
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
                {{ row.original.lastCheck !== null
                    ? new Date(row.original.lastCheck).toLocaleTimeString('en-GB')
                    : '—'
                }}
            </span>
        </template>

        <template #actions-cell="{ row }">
            <UDropdownMenu
                :items="getActions(row.original)"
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
                    aria-label="Endpoint actions"
                />
            </UDropdownMenu>
        </template>
    </UTable>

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
import type { TableColumn, DropdownMenuItem } from '@nuxt/ui'
import DeleteEndpointModal from '~/components/endpoints/DeleteEndpointModal.vue'

type MonitorRecord = {
    id: string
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

const { togglePause, checkNow, bulkUpdateEndpoints, bulkDeleteEndpoints } = useEndpointActions()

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

const openDeleteModal = (endpoint: MonitorRecord) => {
    selectedEndpoint.value = endpoint
    deleteModalOpen.value = true
}

const handleBulkUpdate = async (isPaused: boolean) => {
    if (
        props.mode !== 'endpoints' ||
        !selectedIds.value.length ||
        bulkLoading.value
    ) return

    bulkLoading.value = true

    try {
        const success = await bulkUpdateEndpoints(
            selectedIds.value,
            isPaused
        )

        if (success) {
            rowSelection.value = {}
        }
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
        const success = await bulkDeleteEndpoints(selectedIds.value)

        if (success) {
            rowSelection.value = {}
            bulkDeleteModalOpen.value = false
        }
    } finally {
        bulkLoading.value = false
    }
}

const getActions = (endpoint: MonitorRecord): DropdownMenuItem[][] => {
    return [
        [
            {
                label: 'View details',
                icon: 'i-lucide-eye',
                to: `/monitoring/${endpoint.id}`
            },
            {
                label: 'Edit endpoint',
                icon: 'i-lucide-pencil',
                disabled: true
            }
        ],
        [
            {
                label: 'Check Now',
                icon: 'i-lucide-refresh-cw',
                disabled: endpoint.isPaused,
                onSelect: () => checkNow(endpoint.id)
            },
            {
                label: endpoint.isPaused
                    ? 'Resume monitoring'
                    : 'Pause monitoring',
                icon: endpoint.isPaused
                    ? 'i-lucide-play'
                    : 'i-lucide-pause',
                onSelect: () => togglePause(
                    endpoint.id,
                    endpoint.isPaused ?? false
                )
            }
        ],
        [
            {
                label: 'Delete Endpoint',
                icon: 'i-lucide-trash-2',
                color: 'error',
                onSelect: () => openDeleteModal(endpoint)
            }
        ]
    ]
}

const columns: TableColumn<MonitorRecord>[] = [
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

        'aria-label': 'Select endpoint'
    })
}

const tableColumns = computed(() => {
    const visibleColumns = props.mode === 'logs'
        ? columns.filter(column => column.id !== 'actions')
        : columns

    return props.selectable && props.mode === 'endpoints'
        ? [selectColumn, ...visibleColumns]
        : visibleColumns
})
</script>