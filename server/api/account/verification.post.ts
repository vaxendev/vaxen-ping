import { addMail } from '../../queues/mailQueue'
import { abortable } from '../../utils/abortable'
import { limitVerificationMail } from '../../utils/accountRateLimit'
import { isMailAvailable } from '../../utils/mailer'
import { prisma } from '../../utils/prisma'
import { requireSession } from '../../utils/session'

const QUEUE_MAIL_TIMEOUT_MS = 2000

export default defineEventHandler(async (event) => {
    try {
        const { userId, user } = await requireSession(event)

        if (user.emailVerifiedAt) {
            throw createError({
                statusCode: 409,
                statusMessage: 'Email address is already verified'
            })
        }

        if (!isMailAvailable()) {
            throw createError({
                statusCode: 503,
                statusMessage: 'Email is not set up on this server'
            })
        }

        await limitVerificationMail(event, userId)

        await abortable(
            addMail(prisma, 'EMAIL_VERIFICATION', userId),
            AbortSignal.timeout(QUEUE_MAIL_TIMEOUT_MS)
        ).catch(() => {
            throw createError({
                statusCode: 503,
                statusMessage: 'The email could not be sent. Please try again later.'
            })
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
