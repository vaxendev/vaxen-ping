import type { MailType } from './authTokens'

const mails: Record<MailType, {
    path: string
    subject: string
    intro: string
    action: string
    note: string
}> = {
    PASSWORD_RESET: {
        path: '/reset-password',
        subject: 'Reset your API Monitor password',
        intro: 'Someone asked to reset the password of your API Monitor account.',
        action: 'Choose a new password',
        note: 'The link works once within 30 minutes. If this was not you, ignore this mail and your password stays the same.'
    },
    EMAIL_VERIFICATION: {
        path: '/verify-email',
        subject: 'Verify your email address for API Monitor',
        intro: 'Please confirm that this address belongs to your API Monitor account.',
        action: 'Verify email address',
        note: 'The link works once within 24 hours. If you do not have an account, ignore this mail.'
    }
}

const entities: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    '\'': '&#39;'
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character => entities[character]!)

export const normalizeAppUrl = (url: string) => url.replace(/\/+$/, '')

export function getMailConfig(
    env: Record<string, string | undefined>
): { smtpUrl: string, from: string, appUrl: string } | null {
    if (!env.SMTP_URL || !env.MAIL_FROM || !env.APP_URL) return null

    return { smtpUrl: env.SMTP_URL, from: env.MAIL_FROM, appUrl: normalizeAppUrl(env.APP_URL) }
}

export function getMailLink(type: MailType, appUrl: string, token: string): string {
    return `${appUrl}${mails[type].path}#token=${token}`
}

export function buildMail(
    type: MailType,
    { username, link }: { username: string, link: string }
): { subject: string, text: string, html: string } {
    const { subject, intro, action, note } = mails[type]

    return {
        subject,
        text: `Hello ${username},\n\n${intro}\n\n${action}:\n${link}\n\n${note}\n`,
        html: [
            '<div style="font-family:sans-serif;font-size:15px;line-height:1.5">',
            `<p>Hello ${escapeHtml(username)},</p>`,
            `<p>${intro}</p>`,
            `<p><a href="${escapeHtml(link)}">${action}</a></p>`,
            `<p>${note}</p>`,
            '</div>'
        ].join('\n')
    }
}
