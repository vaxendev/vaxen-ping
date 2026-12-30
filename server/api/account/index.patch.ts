import argon2 from 'argon2'
import { accountUpdateSchema } from '#shared/schemas/account'
import { Prisma } from '../../generated/prisma/client'
import { limitPasswordCheck } from '../../utils/accountRateLimit'
import { lockUser } from '../../utils/authTokens'
import { queueMail } from '../../utils/mailer'
import { withPasswordLimit } from '../../utils/passwordLimiter'
import { prisma } from '../../utils/prisma'
import { requireSession } from '../../utils/session'

const wrongPassword = () => createError({
    statusCode: 403,
    statusMessage: 'Current password is incorrect'
})

export default defineEventHandler(async (event) => {
    try {
        const { userId, user } = await requireSession(event)
        const { username, email, currentPassword } = await readValidatedBody(event, accountUpdateSchema.parse)

        if (email === undefined || email === user.email) {
            if (username !== undefined) {
                await prisma.user.update({ where: { id: userId }, data: { username } })
            }

            return { success: true }
        }

        await limitPasswordCheck(event, userId)

        const { passwordHash } = await prisma.user.findUniqueOrThrow({
            where: { id: userId },
            select: { passwordHash: true }
        })

        if (!await withPasswordLimit(event, () => argon2.verify(passwordHash, currentPassword ?? ''))) {
            throw wrongPassword()
        }

        await prisma.$transaction(async (tx) => {
            await lockUser(tx, userId)

            // A password reset that finished after the check above must win
            const { count } = await tx.user.updateMany({
                where: { id: userId, passwordHash },
                data: { username, email, emailVerifiedAt: null }
            })

            if (!count) throw wrongPassword()

            await tx.authToken.deleteMany({ where: { userId } })
        })

        queueMail('EMAIL_VERIFICATION', userId)

        return { success: true }
    } catch (error: unknown) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
            throw createError({
                statusCode: 409,
                statusMessage: 'Username or email is already in use'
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
