export const useSessionFetch = createUseFetch(() => {
    const { redirectIfSignedOut } = useAuth()

    return {
        onResponseError: async ({ response }) => {
            if (import.meta.client) await redirectIfSignedOut({ statusCode: response.status })
        }
    }
})
