import { Agent, fetch } from 'undici'
import { abortable } from './abortable.ts'
import { validateTargetUrl } from './validateTargetUrl.ts'

interface PublicFetchOptions {
    method: 'GET' | 'HEAD' | 'POST'
    timeoutMs: number
    headers?: Record<string, string>
    body?: string
    httpsOnly?: boolean
    allowOwnHosts?: boolean
}

export async function publicFetch(
    url: string,
    { method, timeoutMs, headers, body, httpsOnly, allowOwnHosts }: PublicFetchOptions
): Promise<{ statusCode: number, retryAfter: string | null }> {
    if (httpsOnly && new URL(url).protocol !== 'https:') {
        throw new Error('Invalid URL protocol')
    }

    const signal = AbortSignal.timeout(timeoutMs)
    const { target, addresses } = await abortable(
        validateTargetUrl(url, signal, undefined, undefined, allowOwnHosts),
        signal
    )
    const address = addresses[0]

    if (!address) {
        throw new Error('No valid IP address found')
    }

    // Connecting to the validated address keeps a second DNS answer from pointing elsewhere
    const dispatcher = new Agent({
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

    try {
        const response = await fetch(target, {
            method,
            headers,
            body,
            dispatcher,
            signal,
            redirect: 'manual'
        })

        // The answer counts, even if closing the connection fails
        await response.body?.cancel().catch(() => {})

        return { statusCode: response.status, retryAfter: response.headers.get('retry-after') }
    } finally {
        await dispatcher.destroy().catch(() => {})
    }
}
