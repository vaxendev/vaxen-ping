import type { HttpMethod } from "../generated/prisma/client"
import { validateTargetUrl } from './validateTargetUrl'
import { Agent, fetch } from 'undici'

interface CheckEndpointOptions {
    url: string
    method: HttpMethod
    timeout: number
}

interface CheckEndpointResult {
    status: 'ONLINE' | 'OFFLINE'
    statusCode: number | null
    responseTime: number | null
    errorMessage: string | null
    checkedAt: Date
}

export async function checkEndpointV2(
    options: CheckEndpointOptions
): Promise<CheckEndpointResult> {
    const { url, method, timeout } = options

    let status: 'ONLINE' | 'OFFLINE' = 'OFFLINE'
    let statusCode: number | null = null
    let responseTime: number | null = null
    let errorMessage: string | null = null

    const start = performance.now()

    let dispatcher: Agent | undefined

    try {
        const { target, addresses } = await validateTargetUrl(url)

        if (method !== 'GET' && method !== 'HEAD') {
            throw new Error('HTTP method is not allowed')
        }

        const address = addresses[0]

        if (!address) {
            throw new Error('No valid IP address found')
        }

        dispatcher = new Agent({
            connect: {
                lookup: (_hostname, options, callback) => {
                    if (options.all) {
                        callback(null, [address])
                    } else {
                        callback(null, address.address, address.family)
                    }
                }
            }
        })

        const response = await fetch(target, {
            method,
            dispatcher,
            signal: AbortSignal.timeout(timeout),
            redirect: 'manual'
        })

        statusCode = response.status

        const isSuccessful = response.status >= 200 && response.status < 400

        status = isSuccessful ? 'ONLINE' : 'OFFLINE'

        if (!isSuccessful) {
            errorMessage = `HTTP ${response.status}`
        }

        await response.body?.cancel()
    } catch (error: unknown) {
        if (error instanceof Error) {
            errorMessage = error.name === 'TimeoutError'
                ? 'Request timeout'
                : error.message
        } else {
            errorMessage = 'Request failed'
        }
    } finally {
        responseTime = Math.round(performance.now() - start)

        await dispatcher?.destroy()
    }

    return {
        status,
        statusCode,
        responseTime,
        errorMessage,
        checkedAt: new Date()
    }
}