import { randomUUID } from 'node:crypto'
import { getRedis } from './redis'

const releaseScript = `
    if redis.call('GET', KEYS[1]) == ARGV[1] then
        return redis.call('DEL', KEYS[1])
    end

    return 0
`

const getKey = (endpointId: string) => `check-lock:${endpointId}`

export async function acquireCheckLock(endpointId: string, ttlMs: number): Promise<string | null> {
    const redis = await getRedis()
    const token = randomUUID()

    const result = await redis.set(getKey(endpointId), token, {
        condition: 'NX',
        expiration: { type: 'PX', value: ttlMs }
    })

    return result === null ? null : token
}

export async function releaseCheckLock(endpointId: string, token: string): Promise<void> {
    try {
        const redis = await getRedis()

        await redis.eval(releaseScript, {
            keys: [getKey(endpointId)],
            arguments: [token]
        })
    } catch {
        // The key expires by itself
    }
}
