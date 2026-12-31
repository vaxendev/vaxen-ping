import { createError } from 'h3'
import { getErrorName } from './errorName.ts'
import { createThrottledLog } from './throttledLog.ts'

const logError = createThrottledLog(undefined, message => console.error(message))

export function toUnavailableError(error: unknown) {
    logError(`[RateLimit] Could not count a request (${getErrorName(error)})`)

    return createError({
        statusCode: 503,
        statusMessage: 'Service temporarily unavailable'
    })
}
