import { createHash } from 'node:crypto'
import type { H3Event } from 'h3'
import { enforceRateLimit, getClientIP } from './authRateLimit'

export async function limitForgotPasswordIP(event: H3Event) {
    await enforceRateLimit(event, `forgot-password:ip:${getClientIP(event)}`, 5, 900)
}

export async function limitForgotPasswordEmail(event: H3Event, email: string) {
    const hash = createHash('sha256').update(email.trim().toLowerCase()).digest('hex')

    await enforceRateLimit(event, `forgot-password:email:${hash}`, 3, 3600)
}

export async function limitResetPasswordIP(event: H3Event) {
    await enforceRateLimit(event, `reset-password:ip:${getClientIP(event)}`, 10, 900)
}

export async function limitVerifyEmailIP(event: H3Event) {
    await enforceRateLimit(event, `verify-email:ip:${getClientIP(event)}`, 20, 900)
}

export async function limitVerificationMail(event: H3Event, userId: string) {
    await enforceRateLimit(event, `account:verification:${userId}`, 3, 3600)
}

export async function limitPasswordCheck(event: H3Event, userId: string) {
    await enforceRateLimit(event, `account:password:${userId}`, 5, 300)
}
