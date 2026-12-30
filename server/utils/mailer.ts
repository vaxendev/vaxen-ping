import nodemailer from 'nodemailer'
import { addNotification } from '../queues/notificationsQueue'
import type { MailType } from './authTokens'
import { buildMail, getMailConfig, getMailLink, normalizeAppUrl } from './mailContent'

const SMTP_TIMEOUT_MS = 15_000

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

    await nodemailer.createTransport({
        url: config.smtpUrl,
        connectionTimeout: SMTP_TIMEOUT_MS,
        greetingTimeout: SMTP_TIMEOUT_MS,
        socketTimeout: SMTP_TIMEOUT_MS
    }).sendMail({
        from: config.from,
        to: user.email,
        ...buildMail(type, { username: user.username, link })
    })
}

// For requests that must not wait for the queue or fail with it
export function queueMail(type: MailType, userId: string): void {
    if (!isMailAvailable()) return

    addNotification('mail', { type, userId }).catch(() => {
        console.error(`[Mail] Could not queue ${type}`)
    })
}
