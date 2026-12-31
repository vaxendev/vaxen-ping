import nodemailer from 'nodemailer'

const SMTP_TIMEOUT_MS = 15_000

export const MAIL_SEND_TIMEOUT_MS = 60_000

export async function sendSmtpMail(
    smtpUrl: string,
    message: { from: string, to: string, subject: string, text: string, html?: string },
    timeoutMs = MAIL_SEND_TIMEOUT_MS
): Promise<void> {
    await nodemailer.createTransport({
        url: smtpUrl,
        connectionTimeout: SMTP_TIMEOUT_MS,
        greetingTimeout: SMTP_TIMEOUT_MS,
        socketTimeout: SMTP_TIMEOUT_MS
    }).sendMail({ ...message, signal: AbortSignal.timeout(timeoutMs) })
}
