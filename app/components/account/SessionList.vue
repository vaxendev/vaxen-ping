<template>
    <UCard>
        <template #header>
            <CardHeader title="Sessions" icon="i-lucide-monitor-smartphone">
                <template #actions>
                    <UButton
                        v-if="hasOthers"
                        label="Sign out all others"
                        color="neutral"
                        variant="outline"
                        class="cursor-pointer"
                        @click="confirming = true"
                    />
                </template>
            </CardHeader>
        </template>

        <div
            v-if="error"
            class="flex flex-wrap items-center justify-between gap-3 text-sm"
            role="alert"
        >
            Could not load your sessions.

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

        <div v-else-if="!data" class="flex flex-col gap-4" aria-busy="true">
            <USkeleton v-for="row in 2" :key="row" class="h-10 w-full" />
        </div>

        <ul
            v-else
            ref="list"
            tabindex="-1"
            aria-label="Sessions"
            class="divide-y divide-default focus:outline-none"
        >
            <li
                v-for="item in sessions"
                :key="item.id"
                class="flex items-center gap-3 py-3 first:pt-0 last:pb-0"
            >
                <UIcon
                    :name="deviceIcons[item.deviceType ?? ''] ?? 'i-lucide-monitor'"
                    class="size-5 shrink-0 text-muted"
                />

                <div class="min-w-0 flex-1 text-sm">
                    <p class="truncate font-medium">
                        {{ item.deviceName ?? 'Unknown device' }}
                    </p>

                    <p class="text-muted wrap-anywhere">
                        <template v-if="item.isCurrent">This device</template>
                        <template v-else>Active <NuxtTime :datetime="item.lastActiveAt" locale="en-GB" relative /></template><template v-if="item.ipAddress">, {{ item.ipAddress }}</template>
                    </p>
                </div>

                <UButton
                    v-if="!item.isCurrent"
                    label="Sign out"
                    :aria-label="`Sign out ${item.deviceName ?? 'unknown device'}`"
                    color="neutral"
                    variant="ghost"
                    size="sm"
                    class="shrink-0 cursor-pointer"
                    :loading="revoking === item.id"
                    :disabled="revoking !== null"
                    @click="revoke(item.id)"
                />
            </li>
        </ul>

        <UModal
            v-model:open="confirming"
            title="Sign out all other sessions?"
            description="Every device except this one has to log in again."
            :content="{ onCloseAutoFocus: onDialogClosed }"
        >
            <template #footer>
                <div class="flex w-full justify-end gap-3">
                    <UButton
                        label="Cancel"
                        color="neutral"
                        variant="outline"
                        class="cursor-pointer"
                        :disabled="revoking !== null"
                        @click="confirming = false"
                    />

                    <UButton
                        label="Sign out all others"
                        color="error"
                        class="cursor-pointer text-white"
                        :loading="revoking === 'all'"
                        @click="revoke('all')"
                    />
                </div>
            </template>
        </UModal>
    </UCard>
</template>

<script setup lang="ts">
import type { AccountSession } from '~/types/auth'

const deviceIcons: Record<string, string> = {
    mobile: 'i-lucide-smartphone',
    tablet: 'i-lucide-tablet'
}

const { user, redirectIfSignedOut } = useAuth()

const toast = useToast()

const { data, status, error, refresh } = useFetch<AccountSession[]>('/api/account/sessions', {
    key: computed(() => `sessions:${user.value?.id ?? 'guest'}`),
    enabled: () => !!user.value,
    cache: 'no-store'
})

const list = useTemplateRef('list')
const confirming = ref(false)
const revoking = ref<string | null>(null)

const sessions = computed(() =>
    [...data.value ?? []].sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent))
)

const hasOthers = computed(() => sessions.value.some(item => !item.isCurrent))

watch(error, error => error && redirectIfSignedOut(error))

function focusList(index = -1) {
    const buttons = list.value?.querySelectorAll('button')

    if (index >= 0 && buttons?.length) {
        buttons[Math.min(index, buttons.length - 1)]!.focus()
    } else {
        list.value?.focus()
    }
}

// The button that opened the dialog is gone once all other sessions are
function onDialogClosed(event: Event) {
    if (hasOthers.value) return

    event.preventDefault()
    focusList()
}

async function revoke(target: string) {
    const index = sessions.value.filter(item => !item.isCurrent).findIndex(item => item.id === target)

    revoking.value = target

    try {
        await $fetch<unknown>(target === 'all' ? '/api/account/sessions' : `/api/account/sessions/${target}`, {
            method: 'DELETE'
        })

        toast.add({
            title: target === 'all' ? 'Other sessions signed out' : 'Session signed out',
            color: 'success',
            icon: 'i-lucide-circle-check'
        })
    } catch (error) {
        if (await redirectIfSignedOut(error)) return

        toast.add({
            title: 'Could not sign out',
            description: getRequestError(error).message,
            color: 'error',
            icon: 'i-lucide-circle-alert'
        })
    }

    await refresh()
    revoking.value = null
    confirming.value = false

    if (target !== 'all') {
        await nextTick()
        focusList(index)
    }
}

defineExpose({ refresh })
</script>
