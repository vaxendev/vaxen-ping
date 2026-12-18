import type { HttpMethod } from "../generated/prisma/client"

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

const allowedOrigins = new Set([
    'https://example.com',
    'https://api.github.com'
])

export async function checkEndpointV2(
    options: CheckEndpointOptions
): Promise<CheckEndpointResult> {
    const { url, method, timeout } = options

    let status: 'ONLINE' | 'OFFLINE' = 'OFFLINE'
    let statusCode: number | null = null
    let responseTime: number | null = null
    let errorMessage: string | null = null

    const start = performance.now()

    try {
        const target = new URL(url)

        if (!allowedOrigins.has(target.origin)) {
            throw new Error('URL is not allowed')
        }

        if (method !== 'GET' && method !== 'HEAD') {
            throw new Error('HTTP method is not allowed')
        }

        const response = await fetch(target, {
            method,
            signal: AbortSignal.timeout(timeout),
            redirect: 'manual'
        })

        statusCode = response.status
        status = response.ok ? 'ONLINE' : 'OFFLINE'

        if (!response.ok) {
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
    }

    return {
        status,
        statusCode,
        responseTime,
        errorMessage,
        checkedAt: new Date()
    }
}