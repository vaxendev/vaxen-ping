import type { H3Event } from 'h3'
import type { Prisma } from '../generated/prisma/client'
import { requireSession } from './session'

export const adminRequired = () => createError({
    statusCode: 403,
    statusMessage: 'Admin access required'
})

export async function requireAdmin(event: H3Event): ReturnType<typeof requireSession> {
    const session = await requireSession(event)

    if (session.user.role !== 'ADMIN') {
        throw adminRequired()
    }

    return session
}

export const adminUserSelect = {
    id: true,
    username: true,
    email: true,
    role: true,
    isActive: true,
    endpointLimit: true,
    lastLoginAt: true,
    createdAt: true,
    _count: { select: { endpoints: true } }
} satisfies Prisma.UserSelect

export function toAdminUser({ _count, ...user }: Prisma.UserGetPayload<{ select: typeof adminUserSelect }>) {
    return { ...user, endpointCount: _count.endpoints }
}
