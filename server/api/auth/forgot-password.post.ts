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

        // Accounts from before registration ignored case can share an address in different
        // spellings. The oldest come first, so that later ones cannot push the first one out.
        const users = await prisma.user.findMany({
            where: { email: getEmailFilter(email), isActive: true },
            orderBy: { createdAt: 'asc' },
            take: 5,
            select: { id: true }
        })

        for (const user of users) {
            queueMail(prisma, 'PASSWORD_RESET', user.id).catch(() => {
                console.error('[Mail] Could not queue PASSWORD_RESET')
            })
        }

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
