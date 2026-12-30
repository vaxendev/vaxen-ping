import { createClient } from 'redis'
import { createThrottledLog } from './throttledLog'

const logError = createThrottledLog()

const redis = createClient({
    url: process.env.REDIS_URL,
    disableOfflineQueue: true,

    commandOptions: {
        timeout: 1000,
        rejectInFlight: true
    },

    socket: {
        connectTimeout: 3000,
        reconnectStrategy: false
    }
})

redis.on('error', () => logError('[Redis] Connection error'))

let connectionPromise: Promise<unknown> | null = null

export async function getRedis() {
    if (!process.env.REDIS_URL) {
        throw new Error('REDIS_URL is not configured')
    }

    if (redis.isReady) {
        return redis
    }

    if (!connectionPromise) {
        connectionPromise = redis.connect().finally(() => {
            connectionPromise = null
        })
    }

    await connectionPromise

    return redis
}