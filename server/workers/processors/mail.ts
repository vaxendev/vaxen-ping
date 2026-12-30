import { UnrecoverableError } from 'bullmq'
import type { NotificationProcessor } from '../../queues/notificationsQueue'
import { createAuthToken, getTokenExpiry, lockUser } from '../../utils/authTokens'
import { isMailAvailable, sendMail } from '../../utils/mailer'
import { prisma } from '../../utils/prisma'

export const processMail: NotificationProcessor<'mail'> = async ({ type, userId }) => {
    if (!isMailAvailable()) {
        console.error('[Mail] SMTP_URL, MAIL_FROM and APP_URL are not all set')
        throw new UnrecoverableError('Mail is not configured')
    }

    const { token, tokenHash } = createAuthToken()

    const user = await prisma.$transaction(async (tx) => {
        await lockUser(tx, userId)

        const user = await tx.user.findUnique({
            where: { id: userId },
            select: { email: true, username: true, isActive: true, emailVerifiedAt: true }
        })

        if (!user?.isActive) return null
        if (type === 'EMAIL_VERIFICATION' && user.emailVerifiedAt) return null

        await tx.authToken.create({
            data: { userId, type, tokenHash, expiresAt: getTokenExpiry(type, new Date()) }
        })

        return user
    })

    if (!user) return

    try {
        await sendMail(type, user, token)
    } catch (error: unknown) {
        await prisma.authToken.deleteMany({ where: { tokenHash } })

        // SMTP messages can contain the address, and BullMQ stores the message of the thrown error
        const code = (error as { code?: unknown } | null)?.code

        console.error(`[Mail] Could not send ${type}${typeof code === 'string' ? ` (${code})` : ''}`)
        throw new Error('Mail could not be sent')
    }
}
