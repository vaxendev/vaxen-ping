export const useEndpointActions = () => {
    const toast = useToast()

    const togglePause = async (id: string, isPaused: boolean) => {
        try {
            await $fetch(`/api/endpoints/${id}`, {
                method: 'PATCH',
                body: {
                    isPaused: !isPaused
                }
            })

            await refreshNuxtData('endpoints')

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

            await refreshNuxtData(['endpoints', 'logs'])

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

            await refreshNuxtData(['endpoints', 'logs'])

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

            await refreshNuxtData('endpoints')

            toast.add({
                title: 'Endpoint added successfully',
                color: 'success'
            })

            return true
        } catch {
            toast.add({
                title: 'Failed to add endpoint',
                color: 'error'
            })

            return false
        }
    }

    return { togglePause, checkNow, deleteEndpoint, addEndpoint }
}