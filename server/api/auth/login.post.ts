import { prisma } from "../../utils/prisma"
import { loginSchema } from '#shared/schemas/auth'
import argon2 from 'argon2'
import { createAuthToken } from '../../utils/authTokens'
import { getDeviceInfo } from '../../utils/device'
import { limitLoginIP, limitLoginAccount } from '../../utils/authRateLimit'
import { withPasswordLimit } from '../../utils/passwordLimiter'

export default defineEventHandler(async (event) => {
    try {
        await limitLoginIP(event)

        const body = await readValidatedBody(
            event,
            loginSchema.parse
        )

        const { username, password, rememberMe } = body
        
        await limitLoginAccount(event, username)

        const user = username.includes('\0') ? null : await prisma.user.findUnique({
            where: {
                username
            }
        })
    
        if (!user) {
            throw createError({
                statusCode: 401,
                statusMessage: 'Invalid username or password'
            })
        }
    
        const isValidPassword = await withPasswordLimit(event, () => 
            argon2.verify(user.passwordHash, password)
        )

        if (!isValidPassword) {
            throw createError({
                statusCode: 401,
                statusMessage: 'Invalid username or password'
            })
        }
    
        if (!user.isActive) {
            throw createError({
                statusCode: 403,
                statusMessage: 'Account is disabled'
            })
        }

        const { token, tokenHash } = createAuthToken()

        const maxAge = rememberMe 
            ? 60 * 60 * 24 * 30
            : 60 * 60 * 24

        const expiresAt = new Date(Date.now() + maxAge * 1000)

        const deviceInfo = getDeviceInfo(event)

        const lastLoginAt = new Date()

        await prisma.$transaction(async (tx) => {
            // Waits for a running password reset or change, whose new hash then ends this login
            const { count } = await tx.user.updateMany({
                where: {
                    id: user.id,
                    passwordHash: user.passwordHash,
                    isActive: true
                },
                data: {
                    lastLoginAt
                }
            })

            if (!count) {
                throw createError({
                    statusCode: 401,
                    statusMessage: 'Invalid username or password'
                })
            }

            await tx.session.create({
                data: {
                    userId: user.id,
                    tokenHash,
                    expiresAt,
                    ...deviceInfo
                }
            })
        })

        setCookie(event, 'session', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            path: '/',
            maxAge: rememberMe ? maxAge : undefined
        })

        return {
            success: true,
            user: {
                id: user.id,
                username: user.username,
                email: user.email,
                role: user.role,
                isActive: user.isActive,
                endpointLimit: user.endpointLimit,
                emailVerifiedAt: user.emailVerifiedAt,
                lastLoginAt,
                createdAt: user.createdAt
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


})