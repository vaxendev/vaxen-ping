import argon2 from 'argon2'
import { passwordChangeSchema } from '#shared/schemas/account'
import { limitPasswordCheck } from '../../utils/accountRateLimit'
import { lockUser } from '../../utils/authTokens'
import { withPasswordLimit } from '../../utils/passwordLimiter'
import { prisma } from '../../utils/prisma'
import { requireSession } from '../../utils/session'

const wrongPassword = () => createError({
    statusCode: 403,
    statusMessage: 'Current password is incorrect'
})

export default defineEventHandler(async (event) => {
    try {
        const session = await requireSession(event)
        const { userId } = session
        const { currentPassword, password } = await readValidatedBody(event, passwordChangeSchema.parse)

        await limitPasswordCheck(event, userId)

        const user = await prisma.user.findUniqueOrThrow({
            where: { id: userId },
            select: { passwordHash: true }
        })

        if (!await withPasswordLimit(event, () => argon2.verify(user.passwordHash, currentPassword))) {
            throw wrongPassword()
        }

        const passwordHash = await withPasswordLimit(event, () =>
            argon2.hash(password, { type: argon2.argon2id })
        )

        await prisma.$transaction(async (tx) => {
            await lockUser(tx, userId)

            // A reset that finished after the check above must win
            const { count } = await tx.user.updateMany({
                where: { id: userId, passwordHash: user.passwordHash },
                data: { passwordHash }
            })

            if (!count) throw wrongPassword()

            await tx.session.deleteMany({ where: { userId, id: { not: session.id } } })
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
