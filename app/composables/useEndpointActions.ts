import type { DropdownMenuItem } from '@nuxt/ui'
import type { EndpointFormState } from '~/types/endpoint'

type EndpointInput = Omit<EndpointFormState, 'enabled'> & { isPaused: boolean }

type ServerError = {
    data?: { statusMessage?: string, data?: { field?: string } }
}

export const getServerMessage = (error: unknown) =>
    (error as ServerError | undefined)?.data?.statusMessage || 'Something went wrong'

const getUrlError = (error: unknown) =>
    (error as ServerError).data?.data?.field === 'url' ? getServerMessage(error) : undefined

const countEndpoints = (count: number) => `${count} ${count === 1 ? 'endpoint' : 'endpoints'}`

export const useEndpointActions = () => {
    const toast = useToast()
    const { user, redirectIfSignedOut } = useAuth()

    const endpointsKey = computed(() =>
        `endpoints:${user.value?.id ?? 'guest'}`
    )

    const getLogDataKeys = (endpointId?: string) =>
        Object.values(getLogKeys(user.value?.id, endpointId))

    const togglePause = async (id: string, isPaused: boolean) => {
        try {
            await $fetch(`/api/endpoints/${id}`, {
                method: 'PATCH',
                body: {
                    isPaused: !isPaused
                }
            })

            await refreshNuxtData(endpointsKey.value)

            toast.add({
                title: isPaused
                    ? 'Monitoring resumed'
                    : 'Monitoring paused',
                color: 'success'
            })
        } catch (error) {
            if (await redirectIfSignedOut(error)) return

            toast.add({
                title: 'Failed to update endpoint',
                description: getServerMessage(error),
                color: 'error'
            })
        }
    }

    const checkNow = async (id: string) => {
        try {
            await $fetch(`/api/endpoints/${id}/check`, {
                method: 'POST'
            })

            await refreshNuxtData([
                endpointsKey.value,
                ...getLogDataKeys(id)
            ])

            toast.add({
                title: 'Endpoint check completed',
                color: 'success'
            })
        } catch (error) {
            if (await redirectIfSignedOut(error)) return

            toast.add({
                title: 'Failed to check endpoint',
                description: getServerMessage(error),
                color: 'error'
            })
        }
    }

    const deleteEndpoint = async (id: string) => {
        try {
            await $fetch(`/api/endpoints/${id}`, {
                method: 'DELETE'
            })

            await refreshNuxtData([
                endpointsKey.value,
                ...getLogDataKeys()
            ])

            toast.add({
                title: 'Endpoint deleted successfully',
                color: 'success'
            })

            return true
        } catch (error) {
            if (await redirectIfSignedOut(error)) return false

            toast.add({
                title: 'Failed to delete endpoint',
                description: getServerMessage(error),
                color: 'error'
            })

            return false
        }
    }

    const addEndpoint = async (body: EndpointInput): Promise<{ success: boolean, urlError?: string }> => {
        try {
            await $fetch('/api/endpoints', {
                method: 'POST',
                body
            })

            await refreshNuxtData(endpointsKey.value)

            toast.add({
                title: 'Endpoint added successfully',
                color: 'success'
            })

            return { success: true }
        } catch (error) {
            if (await redirectIfSignedOut(error)) return { success: false }

            const urlError = getUrlError(error)

            if (urlError) return { success: false, urlError }

            toast.add({
                title: 'Failed to add endpoint',
                description: getServerMessage(error),
                color: 'error'
            })

            return { success: false }
        }
    }

    const updateEndpoint = async (
        id: string,
        body: Partial<EndpointInput>
    ): Promise<{ success: boolean, urlError?: string }> => {
        try {
            await $fetch(`/api/endpoints/${id}`, {
                method: 'PATCH',
                body
            })

            await refreshNuxtData([
                endpointsKey.value,
                ...getLogDataKeys(id)
            ])

            toast.add({
                title: 'Endpoint updated successfully',
                color: 'success'
            })

            return { success: true }
        } catch (error) {
            if (await redirectIfSignedOut(error)) return { success: false }

            const urlError = getUrlError(error)

            if (urlError) return { success: false, urlError }

            toast.add({
                title: 'Failed to update endpoint',
                description: getServerMessage(error),
                color: 'error'
            })

            return { success: false }
        }
    }

    const runBulk = async (
        ids: string[],
        done: string,
        send: (ids: string[]) => Promise<{ count: number }>
    ) => {
        const { count, failedIds, error } = await sendInChunks(ids, send)

        if (error && await redirectIfSignedOut(error)) return failedIds

        await refreshNuxtData([
            endpointsKey.value,
            ...getLogDataKeys()
        ])

        if (count || !failedIds.length) {
            toast.add({
                title: `${countEndpoints(count)} ${done}`,
                color: 'success'
            })
        }

        if (failedIds.length) {
            toast.add({
                title: `${countEndpoints(failedIds.length)} could not be ${done}`,
                description: getServerMessage(error),
                color: 'error'
            })
        }

        return failedIds
    }

    const bulkUpdateEndpoints = (ids: string[], isPaused: boolean) =>
        runBulk(ids, isPaused ? 'paused' : 'resumed', part =>
            $fetch('/api/endpoints/bulk', {
                method: 'PATCH',
                body: { ids: part, isPaused }
            })
        )

    const bulkDeleteEndpoints = (ids: string[]) =>
        runBulk(ids, 'deleted', part =>
            $fetch('/api/endpoints/bulk', {
                method: 'DELETE',
                body: { ids: part }
            })
        )

    const getMenuItems = (
        endpoint: { id: string, isPaused?: boolean },
        { onEdit, onDelete }: { onEdit: () => void, onDelete: () => void }
    ): DropdownMenuItem[][] => [
        [
            {
                label: 'Check now',
                icon: 'i-lucide-play',
                disabled: endpoint.isPaused,
                onSelect: () => checkNow(endpoint.id)
            },
            {
                label: 'View details',
                icon: 'i-lucide-eye',
                to: `/monitoring/${endpoint.id}`
            }
        ],
        [
            {
                label: 'Edit',
                icon: 'i-lucide-pencil',
                onSelect: onEdit
            },
            {
                label: endpoint.isPaused ? 'Resume' : 'Pause',
                icon: endpoint.isPaused ? 'i-lucide-circle-play' : 'i-lucide-pause',
                onSelect: () => togglePause(endpoint.id, endpoint.isPaused ?? false)
            }
        ],
        [
            {
                label: 'Delete',
                icon: 'i-lucide-trash-2',
                color: 'error',
                onSelect: onDelete
            }
        ]
    ]

    return {
        checkNow,
        deleteEndpoint,
        addEndpoint,
        updateEndpoint,
        bulkUpdateEndpoints,
        bulkDeleteEndpoints,
        getMenuItems
    }
}
