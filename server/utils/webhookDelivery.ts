import type { DeliveryStatus, WebhookEvent } from '../generated/prisma/client'
import type { ClaimedDelivery } from '../queues/webhookQueue'
import type { WebhookPayload } from './webhookMessage'
import { getCheckErrorMessage } from './checkErrorMessage.ts'
import {
    MAX_PENDING_DELIVERIES,
    MAX_RETRY_AFTER_MS,
    WEBHOOK_ATTEMPTS,
    WEBHOOK_RETRY_DELAY_MS
} from './monitoringLimits.ts'
import { saveUntilDone } from './saveUntilDone.ts'

export type DeliveryOutcome = 'delivered' | 'retry' | 'failed'

export interface WebhookResult {
    outcome: DeliveryOutcome
    statusCode: number | null
    error: string | null
    retryAfterMs?: number
}

export type WebhookAttempt = { statusCode: number, retryAfter?: string | null } | { error: string }

export interface DeliveryUpdate {
    status: DeliveryStatus
    responseStatus: number | null
    errorMessage: string | null
    retryInMs: number | null
}

interface DeliveryProcessorOptions {
    send(url: string, event: WebhookEvent, payload: WebhookPayload): Promise<WebhookResult>
    save(delivery: ClaimedDelivery, update: DeliveryUpdate): Promise<unknown>
    saveRetryMs?: number
}

export const UNREACHABLE = 'Could not reach the webhook'

const permanentErrors = new Set([
    'Invalid URL',
    'Invalid URL protocol',
    'URL port is not allowed',
    'URL credentials are not allowed',
    'IP address is not allowed'
])

export function getDeliveryOutcome(attempt: WebhookAttempt): DeliveryOutcome {
    if ('error' in attempt) return permanentErrors.has(attempt.error) ? 'failed' : 'retry'

    const { statusCode } = attempt

    if (statusCode >= 200 && statusCode < 300) return 'delivered'

    return statusCode === 408 || statusCode === 429 || statusCode >= 500 ? 'retry' : 'failed'
}

// The check messages also fit a webhook, except that nothing is checked
export const getWebhookUrlError = (error: string) =>
    getCheckErrorMessage(error)?.replace(/ be checked$/, ' be used') ?? UNREACHABLE

export function getDeliveryError(attempt: WebhookAttempt): string {
    if ('statusCode' in attempt) return `The webhook answered with HTTP ${attempt.statusCode}`

    if (attempt.error === 'Invalid URL protocol') return 'The webhook URL must start with https://'

    const message = getWebhookUrlError(attempt.error)

    return message === 'The check failed' ? UNREACHABLE : message
}

// The header holds seconds or an HTTP date
export function getRetryAfterMs(header: string | null | undefined, now: number): number {
    if (!header) return 0

    const delay = /^\d+$/.test(header)
        ? Number(header) * 1000
        : header.endsWith(' GMT') ? Date.parse(header) - now : 0

    return Math.min(Math.max(delay || 0, 0), MAX_RETRY_AFTER_MS)
}

export const getRetryDelay = (attempts: number, retryAfterMs = 0): number =>
    Math.max(WEBHOOK_RETRY_DELAY_MS * 2 ** (attempts - 1), retryAfterMs)

// A receiver that never answers must not fill the queue for everyone else
export const getNewDeliveries = (events: WebhookEvent[], pendingCount: number) =>
    events.map((event, index) => pendingCount + index < MAX_PENDING_DELIVERIES
        ? { event, status: 'PENDING' as const, errorMessage: null }
        : { event, status: 'FAILED' as const, errorMessage: 'Too many notifications are waiting' })

function getUpdate(attempts: number, { outcome, statusCode, error, retryAfterMs }: WebhookResult): DeliveryUpdate {
    if (outcome === 'delivered') {
        return { status: 'DELIVERED', responseStatus: statusCode, errorMessage: null, retryInMs: null }
    }

    const willRetry = outcome === 'retry' && attempts < WEBHOOK_ATTEMPTS

    return {
        status: willRetry ? 'PENDING' : 'FAILED',
        responseStatus: statusCode,
        errorMessage: error ?? UNREACHABLE,
        retryInMs: willRetry ? getRetryDelay(attempts, retryAfterMs) : null
    }
}

export function createDeliveryProcessor({ send, save, saveRetryMs }: DeliveryProcessorOptions) {
    const trySend = async ({ webhookUrl, event, payload }: ClaimedDelivery): Promise<WebhookResult> => {
        try {
            return await send(webhookUrl, event, payload)
        } catch {
            return { outcome: 'retry', statusCode: null, error: UNREACHABLE }
        }
    }

    return async (delivery: ClaimedDelivery): Promise<void> => {
        const update = getUpdate(delivery.attempts, await trySend(delivery))

        await saveUntilDone(() => save(delivery, update), { retryMs: saveRetryMs })
    }
}
