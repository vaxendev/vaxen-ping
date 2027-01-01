import type { HttpMethod } from "../generated/prisma/client"
import { isExpectedStatus } from '../../shared/utils/expectedStatus.ts'
import { publicFetch } from './publicFetch.ts'

interface CheckEndpointOptions {
    url: string
    method: HttpMethod
    timeout: number
    expectedStatus: string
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
    const { url, method, timeout, expectedStatus } = options

    let status: 'ONLINE' | 'OFFLINE' = 'OFFLINE'
    let statusCode: number | null = null
    let errorMessage: string | null = null

    const start = performance.now()

    try {
        if (method !== 'GET' && method !== 'HEAD') {
            throw new Error('HTTP method is not allowed')
        }

        const response = await publicFetch(url, { method, timeoutMs: timeout, allowOwnHosts: true })

        statusCode = response.statusCode

        if (isExpectedStatus(statusCode, expectedStatus)) {
            status = 'ONLINE'
        } else {
            errorMessage = `HTTP ${statusCode}`
        }
    } catch (error: unknown) {
        if (error instanceof Error) {
            errorMessage = error.name === 'TimeoutError'
                ? 'Request timeout'
                : error.message
        } else {
            errorMessage = 'Request failed'
        }
    }

    return {
        status,
        statusCode,
        responseTime: Math.round(performance.now() - start),
        errorMessage,
        checkedAt: new Date()
    }
}
