import { publicFetch } from '../utils/publicFetch.ts'
import {
    getDeliveryError,
    getDeliveryOutcome,
    getRetryAfterMs,
    type WebhookAttempt,
    type WebhookResult
} from '../utils/webhookDelivery.ts'
import {
    buildWebhookMessage,
    getWebhookProvider,
    type WebhookMessageEvent,
    type WebhookPayload
} from '../utils/webhookMessage.ts'

const WEBHOOK_TIMEOUT_MS = 10_000

async function post(url: string, body: string, request: typeof publicFetch): Promise<WebhookAttempt> {
    try {
        return await request(url, {
            method: 'POST',
            timeoutMs: WEBHOOK_TIMEOUT_MS,
            httpsOnly: true,
            headers: { 'Content-Type': 'application/json', 'User-Agent': 'api-monitor' },
            body
        })
    } catch (error: unknown) {
        if (!(error instanceof Error)) return { error: 'Request failed' }

        return { error: error.name === 'TimeoutError' ? 'Request timeout' : error.message }
    }
}

export async function sendWebhook(
    url: string,
    event: WebhookMessageEvent,
    payload: WebhookPayload | null,
    request = publicFetch
): Promise<WebhookResult> {
    const message = buildWebhookMessage(getWebhookProvider(url), event, payload, new Date())
    const attempt = await post(url, JSON.stringify(message), request)
    const outcome = getDeliveryOutcome(attempt)

    return {
        outcome,
        statusCode: 'statusCode' in attempt ? attempt.statusCode : null,
        error: outcome === 'delivered' ? null : getDeliveryError(attempt),
        ...('statusCode' in attempt && attempt.statusCode === 429
            ? { retryAfterMs: getRetryAfterMs(attempt.retryAfter, Date.now()) }
            : {})
    }
}
