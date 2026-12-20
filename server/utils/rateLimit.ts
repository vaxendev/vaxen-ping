import { getRedis } from "./redis";

interface RateLimitOptions {
    key: string
    limit: number
    windowSeconds: number
}

const script = `
    local count = redis.call('INCR', KEYS[1])

    if count == 1 then
        redis.call('EXPIRE', KEYS[1], ARGV[1])
    end

    local ttl = redis.call('TTL', KEYS[1])

    return { count, ttl }
`

export async function rateLimit(options: RateLimitOptions) {
    const { key, limit, windowSeconds } = options

    const redis = await getRedis()

    const result = await redis.eval(script, {
        keys: [`rate-limit:${key}`],
        arguments: [String(windowSeconds)]
    }) as [number, number]

    const [count, ttl] = result

    return {
        allowed: count <= limit,
        remaining: Math.max(0, limit - count),
        retryAfter: Math.max(1, ttl)
    }
}