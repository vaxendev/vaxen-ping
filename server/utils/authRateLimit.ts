import { createError, getRequestHeader, setResponseHeader, type H3Event } from 'h3'
import { rateLimit } from './rateLimit'
import { isIP } from 'node:net'
import ipaddr from 'ipaddr.js'

export async function enforceRateLimit(
    event: H3Event,
    key: string,
    limit: number,
    windowSeconds: number
): Promise<void> {
    const result = await rateLimit({
        key, limit, windowSeconds
    }).catch(() => {
        throw createError({
            statusCode: 503,
            statusMessage: 'Service temporarily unavailable'
        })
    })

    if (!result.allowed) {
        setResponseHeader(event, 'Retry-After', result.retryAfter)

        throw createError({
            statusCode: 429,
            statusMessage: 'Too many requests. Please try again later.' 
        })
    }
}

function normalizeIP(value?: string): string | null {
    if (!value || !isIP(value)) {
        return null
    }

    return ipaddr.process(value).toString()
}
 
export function getClientIP(event: H3Event): string {
    const remoteIP = normalizeIP(
        event.node.req.socket?.remoteAddress
    )

    if (process.env.NODE_ENV === 'development') {
        return remoteIP ?? 'local-dev'
    }

    const trustedProxy = normalizeIP(
        process.env.TRUSTED_PROXY_IP
    )

    if (!trustedProxy) {
        throw createError({
            statusCode: 503,
            statusMessage: 'Proxy configuration unavailable'
        })
    }

    if (remoteIP !== trustedProxy) {
        throw createError({
            statusCode: 403,
            statusMessage: 'Untrusted proxy'
        })
    }

    const clientIP = normalizeIP(
        getRequestHeader(event, 'x-real-ip')
    )

    if (!clientIP) {
        throw createError({
            statusCode: 503,
            statusMessage: 'Client IP could not be determined'
        })
    }

    return clientIP
}

export async function limitLoginIP(event: H3Event) {
    const ip = getClientIP(event)
    
    await enforceRateLimit(event, `login:ip:${ip}`, 20, 300)
}

export async function limitLoginAccount(event: H3Event, username: string) {
    const normalizedUsername = username.trim().toLowerCase()

    await enforceRateLimit(event, `login:account:${normalizedUsername}`, 5, 300)
}

export async function limitRegisterIP(event: H3Event) {
    const ip = getClientIP(event)

    await enforceRateLimit(event, `register:ip:${ip}`, 3, 900)
}
