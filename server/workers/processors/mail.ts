import type { ClaimedMail } from '../../queues/mailQueue'
import { createAuthToken, getTokenExpiry, lockUser } from '../../utils/authTokens'
import { isMailAvailable, sendMail } from '../../utils/mailer'
import { prisma } from '../../utils/prisma'

export async function processMail({ type, userId }: ClaimedMail): Promise<'done' | 'retry'> {
    if (!isMailAvailable()) {
        console.error('[Mail] SMTP_URL, MAIL_FROM and APP_URL are not all set')

        return 'done'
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

    if (!user) return 'done'

    try {
        await sendMail(type, user, token)

        return 'done'
    } catch (error: unknown) {
        await prisma.authToken.deleteMany({ where: { tokenHash } })

        // SMTP messages can contain the address
        const code = (error as { code?: unknown } | null)?.code

        console.error(`[Mail] Could not send ${type}${typeof code === 'string' ? ` (${code})` : ''}`)

        return 'retry'
    }
}
