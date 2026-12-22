import { prisma } from './prisma'
import { createHash } from 'node:crypto'
import type { H3Event } from 'h3'

export async function requireSession(event: H3Event) {
    try {

        const token = getCookie(event, 'session')
    
        if (!token) {
            throw createError({
                statusCode: 401,
                statusMessage: 'Unauthorized'
            })
        }
    
        const tokenHash = createHash('sha256')
            .update(token)
            .digest('hex')
    
        const session = await prisma.session.findUnique({
            where: {
                tokenHash
            },
            include: {
                user: true
            }
        })
    
        if (!session) {
            throw createError({
                statusCode: 401,
                statusMessage: 'Invalid session'
            })
        }
    
        if (session.expiresAt <= new Date()) {
            await prisma.session.deleteMany({
                where: {
                    id: session.id
                }
            })
    
            deleteCookie(event, 'session', {
                path: '/'
            })
    
            throw createError({
                statusCode: 401,
                statusMessage: 'Session expired'
            })
        }
    
        if (!session.user.isActive) {
            throw createError({
                statusCode: 403,
                statusMessage: 'Account is disabled'
            })
        }

        if (Date.now() - session.lastActiveAt.getTime() >= 60_000) {
            await prisma.session.updateMany({
                where: {
                    id: session.id
                },
                data: {
                    lastActiveAt: new Date()
                }
            })
        }

        return {
            id: session.id,
            userId: session.userId,
            expiresAt: session.expiresAt,
            user: {
                id: session.user.id,
                username: session.user.username,
                email: session.user.email,
                role: session.user.role,
                isActive: session.user.isActive,
                endpointLimit: session.user.endpointLimit,
                emailVerifiedAt: session.user.emailVerifiedAt,
                lastLoginAt: session.user.lastLoginAt,
                createdAt: session.user.createdAt
            }
        }
    } catch (error: unknown) {
        if (isError(error)) {
            throw error
        }

        throw createError({
            statusCode: 500,
            statusMessage: 'Internal Server Error'
        })
    }
}