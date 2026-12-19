export default defineNuxtRouteMiddleware(async () => {
    const { initialized, isAuthenticated, fetchSession } = useAuth()

    if (!initialized.value) {
        await fetchSession()
    }

    if (isAuthenticated.value) {
        return navigateTo('/dashboard')
    }
})