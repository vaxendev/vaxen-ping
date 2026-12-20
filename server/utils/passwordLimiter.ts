import { createError, setResponseHeader, type H3Event } from 'h3'

const MAX_CONCURRENT_OPERATIONS = 4

let activeOperations = 0

export async function withPasswordLimit<T>(event: H3Event, operation: () => Promise<T>): Promise<T>  {
    if (activeOperations >= MAX_CONCURRENT_OPERATIONS) {
        setResponseHeader(event, 'Retry-After', 1)

        throw createError({
            statusCode: 503,
            statusMessage: 'Authentication service is busy'
        })
    }

    activeOperations++

    try {
        return await operation()
    } finally {
        activeOperations--
    }
}