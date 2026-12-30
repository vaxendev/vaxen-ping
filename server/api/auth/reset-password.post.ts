import argon2 from 'argon2'
import { resetPasswordSchema } from '#shared/schemas/auth'
import { limitResetPasswordIP } from '../../utils/accountRateLimit'
import { consumeAuthToken, hashAuthToken, lockUser } from '../../utils/authTokens'
import { withPasswordLimit } from '../../utils/passwordLimiter'
import { prisma } from '../../utils/prisma'

const invalidLink = () => createError({
    statusCode: 400,
    statusMessage: 'This link is invalid or has expired'
})

export default defineEventHandler(async (event) => {
    try {
        await limitResetPasswordIP(event)

        const { token, password } = await readValidatedBody(event, resetPasswordSchema.parse)
        const tokenHash = hashAuthToken(token)

        const found = await prisma.authToken.findFirst({
            where: {
                tokenHash,
                type: 'PASSWORD_RESET',
                expiresAt: { gt: new Date() },
                user: { isActive: true }
            },
            select: { userId: true }
        })

        if (!found) throw invalidLink()

        const { userId } = found
        const passwordHash = await withPasswordLimit(event, () =>
            argon2.hash(password, { type: argon2.argon2id })
        )

        await prisma.$transaction(async (tx) => {
            await lockUser(tx, userId)

            if (!await consumeAuthToken(tx, 'PASSWORD_RESET', tokenHash)) throw invalidLink()

            await tx.user.update({ where: { id: userId }, data: { passwordHash } })
            await tx.session.deleteMany({ where: { userId } })
            await tx.authToken.deleteMany({ where: { userId, type: 'PASSWORD_RESET' } })
        })

        return { success: true }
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
