import { forgotPasswordSchema } from '#shared/schemas/auth'
import { limitForgotPasswordEmail, limitForgotPasswordIP } from '../../utils/accountRateLimit'
import { getEmailFilter } from '../../utils/emailFilter'
import { isMailAvailable, queueMail } from '../../utils/mailer'
import { prisma } from '../../utils/prisma'

export default defineEventHandler(async (event) => {
    try {
        await limitForgotPasswordIP(event)

        const { email } = await readValidatedBody(event, forgotPasswordSchema.parse)

        if (!isMailAvailable()) {
            throw createError({
                statusCode: 503,
                statusMessage: 'Password reset by email is not set up on this server'
            })
        }

        await limitForgotPasswordEmail(event, email)

        // Addresses are unique only with their case. The oldest accounts come first, so
        // that nobody can push one out by registering other spellings of its address.
        const users = await prisma.user.findMany({
            where: { email: getEmailFilter(email), isActive: true },
            orderBy: { createdAt: 'asc' },
            take: 5,
            select: { id: true }
        })

        for (const user of users) queueMail('PASSWORD_RESET', user.id)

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
