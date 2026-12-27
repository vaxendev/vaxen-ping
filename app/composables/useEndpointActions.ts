export const useEndpointActions = () => {
    const toast = useToast()
    const { user } = useAuth()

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
        } catch {
            toast.add({
                title: 'Failed to update endpoint',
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
        } catch {
            toast.add({
                title: 'Failed to check endpoint',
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
        } catch {
            toast.add({
                title: 'Failed to delete endpoint',
                color: 'error'
            })

            return false
        }
    }

    const addEndpoint = async (body: {
        name: string
        url: string
        method: 'GET' | 'HEAD'
        interval: number
        timeout: number
        isPaused: boolean
    }) => {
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
            const err = error as {
                data?: { statusMessage?: string, data?: { field?: string } }
            }

            if (err.data?.data?.field === 'url') {
                return { success: false, urlError: err.data.statusMessage }
            }

            toast.add({
                title: 'Failed to add endpoint',
                description: err.data?.statusMessage || 'Something went wrong',
                color: 'error'
            })

            return { success: false }
        }
    }

    const bulkUpdateEndpoints = async (ids: string[], isPaused: boolean) => {
        try {
            const result = await $fetch('/api/endpoints/bulk', {
                method: 'PATCH',
                body: {
                    ids,
                    isPaused
                }
            })

            await refreshNuxtData([
                endpointsKey.value,
                ...getLogDataKeys()
            ])

            toast.add({
                title: `${result.count} endpoints ${isPaused ? 'paused' : 'resumed'}`,
                color: 'success'
            })

            return true
        } catch {
            toast.add({
                title: 'Failed to update endpoints',
                color: 'error'
            })

            return false
        }
    }

    const bulkDeleteEndpoints = async (ids: string[]) => {
        try {
            const result = await $fetch('/api/endpoints/bulk', {
                method: 'DELETE',
                body: {
                    ids
                }
            })

            await refreshNuxtData([
                endpointsKey.value,
                ...getLogDataKeys()
            ])

            toast.add({
                title: `${result.count} endpoints deleted successfully`,
                color: 'success'
            })

            return true
        } catch {
            toast.add({
                title: 'Failed to delete endpoints',
                color: 'error'
            })

            return false
        }
    }

    const updateEndpoint = async (
        id: string,
        body: Partial<{
            name: string
            url: string
            method: 'GET' | 'HEAD'
            interval: number
            timeout: number
            isPaused: boolean
        }>
    ) => {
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

            return true
        } catch (error) {
            const err = error as {
                data?: { statusMessage?: string }
            }

            toast.add({
                title: 'Failed to update endpoint',
                description: err.data?.statusMessage || 'Something went wrong',
                color: 'error'
            })

            return false
        }
    }

    return { togglePause, checkNow, deleteEndpoint, addEndpoint, bulkUpdateEndpoints, bulkDeleteEndpoints, updateEndpoint }
}