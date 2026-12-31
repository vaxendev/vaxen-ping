import { abortable } from './abortable'
import { RATE_LIMIT_TIMEOUT_MS } from './monitoringLimits'
import { prisma } from './prisma'
import { hitRateLimit } from './rateLimitStore'

interface RateLimitOptions {
    key: string
    limit: number
    windowSeconds: number
}

export async function rateLimit(options: RateLimitOptions) {
    const { key, limit, windowSeconds } = options

    const { count, retryAfter } = await abortable(
        hitRateLimit(prisma, key, windowSeconds),
        AbortSignal.timeout(RATE_LIMIT_TIMEOUT_MS)
    )

    return {
        allowed: count <= limit,
        remaining: Math.max(0, limit - count),
        retryAfter: Math.max(1, retryAfter)
    }
}
