import { readSettings } from './connection.mjs'

export function describeSettings(env) {
    const registration = env.NUXT_PUBLIC_REGISTRATION_ENABLED

    return {
        mail: Boolean(env.SMTP_URL && env.MAIL_FROM),
        registration: registration === undefined || registration.trim().toLowerCase() === 'true',
        blocked: (env.BLOCKED_TARGET_IPS ?? '').split(',').map(entry => entry.trim()).filter(Boolean)
    }
}

if (import.meta.main) {
    console.log(JSON.stringify(describeSettings(readSettings())))
}
