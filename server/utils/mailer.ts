import { addMail } from '../queues/mailQueue'
import type { MailType } from './authTokens'
import { buildMail, getMailConfig, getMailLink, normalizeAppUrl } from './mailContent'
import { sendSmtpMail } from './smtpSend'
import type { SqlDb } from './sqlDb'

export function isMailAvailable(): boolean {
    return process.env.NODE_ENV === 'development' || getMailConfig(process.env) !== null
}

export async function sendMail(
    type: MailType,
    user: { email: string, username: string },
    token: string
): Promise<void> {
    const config = getMailConfig(process.env)

    if (!config) {
        if (process.env.NODE_ENV !== 'development') {
            throw new Error('Mail is not configured')
        }

        const appUrl = normalizeAppUrl(process.env.APP_URL || 'http://localhost:3000')

        console.log(`[Mail] ${type}: ${getMailLink(type, appUrl, token)}`)

        return
    }

    const link = getMailLink(type, config.appUrl, token)

    await sendSmtpMail(config.smtpUrl, {
        from: config.from,
        to: user.email,
        ...buildMail(type, { username: user.username, link })
    })
}

export async function queueMail(db: SqlDb, type: MailType, userId: string): Promise<void> {
    if (isMailAvailable()) await addMail(db, type, userId)
}
