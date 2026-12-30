import type { User, Session, SessionResponse } from '~/types/auth'
import type { LoginSchema, RegisterSchema } from '#shared/schemas/auth'

export const useAuth = () => {
    const user = useState<User | null>('auth:user', () => null)
    const session = useState<Session | null>('auth:session', () => null)
    const pending = useState<boolean>('auth:pending', () => false)
    const initialized = useState<boolean>('auth:initialized', () => false)

    const isAuthenticated = computed(() => user.value !== null)
    const isAdmin = computed(() => user.value?.role === 'ADMIN')

    const requestFetch = useRequestFetch()

    const fetchSession = async () => {
        pending.value = true

        try {
            const data = await requestFetch<SessionResponse>('/api/auth/session')
    
            user.value = data.user
            session.value = data.session
            initialized.value = true
        } catch (error) {
            const status = (error as { statusCode?: number }).statusCode

            if (status === 401 || status === 403) {
                user.value = null
                session.value = null
                initialized.value = true
            } else {
                throw error
            }
        } finally {
            pending.value = false
        }
    }

    const login = async (credentials: LoginSchema) => {
        pending.value = true

        try {
            await $fetch('/api/auth/login', {
                method: 'POST',
                body: credentials
            })

            await fetchSession()
        } finally {
            pending.value = false
        }
    }

    const register = async (credentials: RegisterSchema) => {
        pending.value = true

        try {
            const response = await $fetch('/api/auth/register', {
                method: 'POST',
                body: credentials
            })

            return response
        } finally {
            pending.value = false
        }
    }

    const clearSession = () => {
        user.value = null
        session.value = null
        initialized.value = true

        clearNuxtData()
    }

    const redirectIfSignedOut = async (error: unknown) => {
        if (getRequestError(error).statusCode !== 401) return false

        if (user.value) {
            clearSession()
            await navigateTo('/login')
        }

        return true
    }

    const logout = async () => {
        pending.value = true

        try {
            await $fetch('/api/auth/logout', {
                method: 'POST'
            })

            clearSession()
        } finally {
            pending.value = false
        }
    }

    return {
        user,
        session,
        pending,
        initialized,
        isAuthenticated,
        isAdmin,
        fetchSession,
        login,
        register,
        clearSession,
        redirectIfSignedOut,
        logout
    }
}