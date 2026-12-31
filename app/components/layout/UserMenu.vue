<template>
    <UPopover
        v-model:open="open"
        :content="{ side: 'top', align: 'start', sideOffset: 8 }"
        :ui="{ content: 'w-72 rounded-xl' }"
    >
        <button
            type="button"
            class="flex w-full items-center gap-3 rounded-xl border border-default bg-elevated/10 p-3 text-left transition-colors hover:bg-elevated cursor-pointer"
        >
            <div class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-red-500/15 font-semibold text-red-400">
                {{ initials }}
            </div>

            <div class="flex min-w-0 flex-1 flex-col gap-1">
                <span class="truncate text-sm font-semibold">
                    {{ user?.username || 'Username' }}
                </span>

                <span class="text-xs text-muted">
                    Personal account
                </span>
            </div>

            <UIcon
                :name="open ? 'i-lucide-chevron-down' : 'i-lucide-chevron-up'"
                class="size-4 shrink-0 text-muted"
            />
        </button>

        <template #content>
            <div class="flex flex-col">
                <div class="flex flex-col gap-4 p-4">
                    <div class="flex items-center gap-3">
                        <div class="flex size-12 shrink-0 items-center justify-center rounded-xl bg-red-500/15 font-semibold text-red-400">
                            {{ initials }}
                        </div>

                        <div class="min-w-0">
                            <p class="truncate font-semibold">
                                {{ user?.username }}
                            </p>

                            <p class="truncate text-sm text-muted">
                                {{ user?.email }}
                            </p>
                        </div>
                    </div>

                    <div class="flex flex-col gap-3 rounded-lg border border-default bg-default p-3">
                        <div class="flex items-center justify-between text-xs">
                            <span class="text-muted">
                                Endpoint usage
                            </span>

                            <span class="font-medium">
                                {{ endpointCount ?? '—' }} / {{ endpointLimit }}
                            </span>
                        </div>

                        <div class="h-1.5 overflow-hidden rounded-full bg-elevated">
                            <div
                                v-if="endpointCount !== undefined"
                                class="h-full rounded-full bg-red-500 transition-all"
                                :style="{ width: `${usagePercentage}%` }"
                            />
                        </div>
                    </div>
                </div>

                <USeparator />

                <div class="flex flex-col gap-1 p-2">
                    <UButton
                        label="My account"
                        icon="i-lucide-user-round"
                        trailing-icon="i-lucide-chevron-right"
                        color="neutral"
                        variant="ghost"
                        to="/account"
                        class="w-full py-2.5 cursor-pointer"
                        block
                        :ui="{ label: 'flex-1 text-left' }"
                        @click="close"
                    />

                    <UButton
                        label="Security & sessions"
                        icon="i-lucide-shield-check"
                        trailing-icon="i-lucide-chevron-right"
                        color="neutral"
                        variant="ghost"
                        to="/account/security"
                        class="w-full py-2.5 cursor-pointer"
                        block
                        :ui="{ label: 'flex-1 text-left' }"
                        @click="close"
                    />

                    <UButton
                        label="Settings"
                        icon="i-lucide-settings"
                        trailing-icon="i-lucide-chevron-right"
                        color="neutral"
                        variant="ghost"
                        to="/settings"
                        class="w-full py-2.5 cursor-pointer"
                        block
                        :ui="{ label: 'flex-1 text-left' }"
                        @click="close"
                    />
                </div>

                <USeparator />

                <div class="p-2">
                    <UButton
                        label="Log out"
                        icon="i-lucide-log-out"
                        color="error"
                        variant="ghost"
                        :loading="pending"
                        class="w-full justify-start py-2.5 cursor-pointer"
                        @click="handleLogout"
                    />
                </div>
            </div>
        </template>
    </UPopover>
</template>

<script setup lang="ts">
const { user, logout, pending } = useAuth()

const { data, endpointLimit, usagePercentage } = useEndpoints()

const endpointCount = computed(() => data.value?.length)

const toast = useToast()

const open = ref(false)

const emit = defineEmits<{
    navigate: []
}>()

const close = () => {
    open.value = false
    emit('navigate')
}

const initials = computed(() =>
    user.value?.username.slice(0, 2).toUpperCase() || 'U'
)

async function handleLogout() {
    try {
        await logout()
        open.value = false

        await navigateTo('/login', { replace: true })
    } catch {
        toast.add({
            title: 'Logout failed',
            description: 'Something went wrong',
            color: 'error',
            icon: 'i-lucide-circle-alert'
        })
    }
}
</script>