import { verifyEmailSchema } from '#shared/schemas/auth'
import { limitVerifyEmailIP } from '../../utils/accountRateLimit'
import { consumeAuthToken, hashAuthToken, lockUser } from '../../utils/authTokens'
import { prisma } from '../../utils/prisma'

const invalidLink = () => createError({
    statusCode: 400,
    statusMessage: 'This link is invalid or has expired'
})

export default defineEventHandler(async (event) => {
    try {
        await limitVerifyEmailIP(event)

        const { token } = await readValidatedBody(event, verifyEmailSchema.parse)
        const tokenHash = hashAuthToken(token)

        const found = await prisma.authToken.findFirst({
            where: { tokenHash, type: 'EMAIL_VERIFICATION', expiresAt: { gt: new Date() } },
            select: { userId: true }
        })

        if (!found) throw invalidLink()

        const { userId } = found

        await prisma.$transaction(async (tx) => {
            await lockUser(tx, userId)

            if (!await consumeAuthToken(tx, 'EMAIL_VERIFICATION', tokenHash)) throw invalidLink()

            await tx.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } })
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
