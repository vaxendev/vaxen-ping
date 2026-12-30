import { Redis } from 'ioredis'
import { createThrottledLog } from '../utils/throttledLog'

const log = createThrottledLog()

export const logQueueError = () => log('[Queue] Redis connection error')

export function createQueueConnection(): Redis {
    if (!process.env.REDIS_URL) {
        throw new Error('REDIS_URL is not configured')
    }

    const connection = new Redis(process.env.REDIS_URL, {
        maxRetriesPerRequest: null,
        retryStrategy: times => Math.min(times * 1000, 20_000)
    })

    connection.on('error', logQueueError)

    return connection
}
