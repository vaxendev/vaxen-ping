<template>
    <UCard
        class="flex min-w-0 shrink-0 flex-col lg:min-h-0 lg:flex-1 lg:shrink"
        :ui="{
            body: 'flex min-h-0 flex-1 flex-col gap-4 overflow-hidden p-4 sm:p-4',
            footer: 'shrink-0 p-0 sm:p-0'
        }"
    >
        <UInput
            v-model="search"
            type="search"
            icon="i-lucide-search"
            placeholder="Search by username or email..."
            aria-label="Search users"
            maxlength="200"
            class="w-full shrink-0 sm:w-80"
        />

        <LoadError
            v-if="error"
            text="Could not load the users."
            :loading="status === 'pending'"
            class="shrink-0"
            @retry="refresh()"
        />

        <UTable
            v-if="data || !error"
            :data="data?.items ?? []"
            :columns="columns"
            :loading="!data"
            :empty="data ? 'No users found' : 'Loading users...'"
            :get-row-id="(row: AdminUser) => row.id"
            :column-pinning="{ right: ['actions'] }"
            sticky
            class="min-h-0 flex-1"
            :ui="{
                thead: 'bg-elevated',
                th: 'text-muted font-medium py-2 px-3 first:rounded-tl-lg last:rounded-tr-lg',
                td: 'text-default py-2.5 px-3',
                separator: 'bg-(--ui-border)'
            }"
        >
            <template #username-cell="{ row }">
                <div class="w-36 sm:w-auto sm:max-w-xs">
                    <p class="truncate font-medium text-highlighted">
                        {{ row.original.username }}<span v-if="isSelf(row.original)" class="font-normal text-muted"> (you)</span>
                    </p>

                    <p :title="row.original.email" class="truncate text-xs text-muted">
                        {{ row.original.email }}
                    </p>

                    <p v-if="row.original.role === 'ADMIN'" class="text-xs text-muted sm:hidden">
                        Admin
                    </p>
                </div>
            </template>

            <template #role-cell="{ row }">
                {{ row.original.role === 'ADMIN' ? 'Admin' : 'User' }}
            </template>

            <template #isActive-cell="{ row }">
                <span class="flex items-center gap-2">
                    <span :class="['size-1.5 rounded-full', row.original.isActive ? 'bg-success' : 'bg-error']" />
                    {{ row.original.isActive ? 'Active' : 'Disabled' }}
                </span>
            </template>

            <template #endpointCount-cell="{ row }">
                <span class="tabular-nums">{{ row.original.endpointCount }} / {{ row.original.endpointLimit }}</span>
            </template>

            <template #lastLoginAt-cell="{ row }">
                <NuxtTime
                    v-if="row.original.lastLoginAt"
                    :datetime="row.original.lastLoginAt"
                    locale="en-GB"
                    date-style="medium"
                />
                <template v-else>Never</template>
            </template>

            <template #createdAt-cell="{ row }">
                <NuxtTime :datetime="row.original.createdAt" locale="en-GB" date-style="medium" />
            </template>

            <template #actions-cell="{ row }">
                <div class="flex justify-end">
                    <UDropdownMenu
                        :items="getMenuItems(row.original)"
                        :content="{ align: 'end' }"
                        :ui="{
                            content: 'w-56 rounded-lg p-1',
                            item: 'gap-3 px-3 py-2 cursor-pointer data-disabled:cursor-not-allowed',
                            itemLeadingIcon: 'size-4'
                        }"
                    >
                        <UButton
                            :id="`user-actions-${row.original.id}`"
                            icon="i-lucide-ellipsis-vertical"
                            color="neutral"
                            variant="ghost"
                            size="sm"
                            class="cursor-pointer"
                            :aria-label="`Actions for ${row.original.username}`"
                        />
                    </UDropdownMenu>
                </div>
            </template>
        </UTable>

        <template #footer>
            <TablePagination
                v-model:page="page"
                v-model:page-size="pageSize"
                :total="data?.total ?? 0"
                label="users"
            />
        </template>
    </UCard>

    <EndpointLimitModal
        v-model:open="limitOpen"
        :user="selected"
        :update="updateLimit"
        :content="{ onCloseAutoFocus: focusActions }"
    />

    <UModal
        v-model:open="disableOpen"
        :title="`Disable ${selected?.username}?`"
        description="They are signed out everywhere and cannot log in. Their endpoints are not checked until you enable the account again."
        :content="{ onCloseAutoFocus: focusActions }"
    >
        <template #footer>
            <div class="flex w-full justify-end gap-3">
                <UButton
                    label="Cancel"
                    color="neutral"
                    variant="outline"
                    class="cursor-pointer"
                    :disabled="disabling"
                    @click="disableOpen = false"
                />

                <UButton
                    label="Disable account"
                    color="error"
                    class="cursor-pointer text-white"
                    :loading="disabling"
                    @click="disable"
                />
            </div>
        </template>
    </UModal>
</template>

<script setup lang="ts">
import type { DropdownMenuItem, TableColumn } from '@nuxt/ui'
import type { FetchResult } from '#app'

type UserList = FetchResult<'/api/admin/users', 'get'>
type AdminUser = UserList['items'][number]

definePageMeta({
    middleware: ['auth', 'admin']
})

const { user, isAdmin, fetchSession, redirectIfSignedOut } = useAuth()

const toast = useToast()

const search = ref('')
const debouncedSearch = ref('')
const page = ref(1)
const pageSize = ref(25)

let searchTimer: ReturnType<typeof setTimeout>

watch(search, (value) => {
    clearTimeout(searchTimer)

    searchTimer = setTimeout(() => {
        debouncedSearch.value = value.trim()
    }, 300)
})

onUnmounted(() => {
    clearTimeout(searchTimer)
})

// Must stay above useFetch, so that a filter change sends one request with page 1
watch([debouncedSearch, pageSize], () => {
    page.value = 1
})

// useFetch falls back to default() on an error, so this keeps the rows and the page
const lastResponse = shallowRef<UserList>()

const { data, status, error, refresh } = useSessionFetch('/api/admin/users', {
    key: computed(() => `admin-users:${user.value?.id ?? 'guest'}`),
    query: { page, pageSize, search: debouncedSearch },
    enabled: () => !!user.value,
    cache: 'no-store',
    transform: (response: UserList) => {
        lastResponse.value = response

        return response
    },
    default: () => lastResponse.value
})

// Server-rendered data arrives without a transform call in the browser
lastResponse.value ??= data.value

watch(error, error => error && leaveIfNotAllowed(error))

const columns: TableColumn<AdminUser>[] = [
    { accessorKey: 'username', header: 'User' },
    {
        accessorKey: 'role',
        header: 'Role',
        meta: { class: { th: 'hidden sm:table-cell', td: 'hidden sm:table-cell' } }
    },
    { accessorKey: 'isActive', header: 'Status' },
    { accessorKey: 'endpointCount', header: 'Endpoints' },
    { accessorKey: 'lastLoginAt', header: 'Last login' },
    { accessorKey: 'createdAt', header: 'Registered' },
    {
        id: 'actions',
        header: () => h('span', { class: 'sr-only' }, 'Actions'),
        meta: { class: { th: 'bg-elevated', td: 'bg-default' } }
    }
]

const selected = ref<AdminUser | null>(null)
const limitOpen = ref(false)
const disableOpen = ref(false)
const disabling = ref(false)

const isSelf = (item: AdminUser) => item.id === user.value?.id

const getMenuItems = (item: AdminUser): DropdownMenuItem[][] => [
    [{
        label: 'Change limit',
        icon: 'i-lucide-gauge',
        onSelect: () => {
            selected.value = item
            limitOpen.value = true
        }
    }],
    [item.isActive
        ? {
            label: 'Disable account',
            icon: 'i-lucide-user-x',
            color: 'error',
            disabled: isSelf(item),
            onSelect: () => {
                selected.value = item
                disableOpen.value = true
            }
        }
        : {
            label: 'Enable account',
            icon: 'i-lucide-user-check',
            onSelect: () => updateUser(item, { isActive: true }, `${item.username} enabled`)
        }]
]

// The menu item that opened the dialog is gone by the time the dialog closes
function focusActions(event: Event) {
    event.preventDefault()
    document.getElementById(`user-actions-${selected.value?.id}`)?.focus()
}

async function leaveIfNotAllowed(error: unknown) {
    if (await redirectIfSignedOut(error)) return true
    if (getRequestError(error).statusCode !== 403) return false

    await fetchSession().catch(() => {})

    if (isAdmin.value) return false

    await navigateTo(user.value ? '/dashboard' : '/login')

    return true
}

async function updateUser(
    item: AdminUser,
    body: { endpointLimit?: number, isActive?: boolean },
    title: string
) {
    try {
        await $fetch<unknown>(`/api/admin/users/${item.id}`, { method: 'PATCH', body })
    } catch (error) {
        if (await leaveIfNotAllowed(error)) return false

        toast.add({
            title: `Could not update ${item.username}`,
            description: getRequestError(error).message,
            color: 'error',
            icon: 'i-lucide-circle-alert'
        })

        return false
    }

    toast.add({
        title,
        color: 'success',
        icon: 'i-lucide-circle-check'
    })

    // The sidebar shows the admin's own limit
    await Promise.all([refresh(), isSelf(item) && fetchSession().catch(() => {})])

    return true
}

const updateLimit = (endpointLimit: number) =>
    updateUser(selected.value!, { endpointLimit }, `Endpoint limit set to ${endpointLimit}`)

async function disable() {
    if (!selected.value || disabling.value) return

    disabling.value = true

    try {
        if (await updateUser(selected.value, { isActive: false }, `${selected.value.username} disabled`)) {
            disableOpen.value = false
        }
    } finally {
        disabling.value = false
    }
}
</script>
