import { prisma } from "../../utils/prisma"
import { Prisma } from '../../generated/prisma/client'
import { registerSchema } from '#shared/schemas/auth'
import { isRegistrationEnabled } from '#shared/utils/registration'
import { limitRegisterIP } from '../../utils/authRateLimit'
import { withPasswordLimit } from '../../utils/passwordLimiter'
import { getEmailFilter } from '../../utils/emailFilter'
import { queueMail } from '../../utils/mailer'
import argon2 from 'argon2'

export default defineEventHandler(async (event) => {
    try {
        if (!isRegistrationEnabled(useRuntimeConfig(event).public.registrationEnabled)) {
            throw createError({
                statusCode: 403,
                statusMessage: 'Registration is closed'
            })
        }

        await limitRegisterIP(event)

        const body = await readValidatedBody(
            event,
            registerSchema.parse
        )
    
        const { username, email, password } = body
    
        const existingUser = await prisma.user.findFirst({
            where: {
                OR: [
                    { username },
                    { email: getEmailFilter(email) }
                ]
            }
        })
    
        if (existingUser) {
            throw createError({
                statusCode: 409,
                statusMessage: 'User already exists'
            })
        }
    
        const passwordHash = await withPasswordLimit(event, () => 
            argon2.hash(password, {
                type: argon2.argon2id
            })
        )
    
        const user = await prisma.$transaction(async (tx) => {
            const user = await tx.user.create({
                data: {
                    username,
                    email,
                    passwordHash
                }
            })

            await queueMail(tx, 'EMAIL_VERIFICATION', user.id)

            return user
        })

        setResponseStatus(event, 201)
    
        return {
            success: true,
            user: {
                id: user.id,
                username: user.username,
                email: user.email,
                role: user.role,
                endpointLimit: user.endpointLimit,
                createdAt: user.createdAt
            }
        }
    } catch (error: unknown) {
        if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === 'P2002'
        ) {
            throw createError({
                statusCode: 409,
                statusMessage: 'User already exists'
            })
        }

        if (isError(error)) {
            throw error
        }

        throw createError({
            statusCode: 500,
            statusMessage: 'Internal Server Error'
        })
    }
})