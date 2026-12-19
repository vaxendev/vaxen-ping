export interface User {
    id: string
    username: string
    email: string
    role: 'USER' | 'ADMIN'
    isActive: boolean
    endpointLimit: number
    emailVerifiedAt: string | null
    lastLoginAt: string | null
    createdAt: string
}

export interface Session {
    id: string
    expiresAt: string
}

export interface SessionResponse {
    success: boolean
    user: User
    session: Session
}

export interface LoginResponse {
    success: boolean
    user: User
}