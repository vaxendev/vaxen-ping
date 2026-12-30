import type { DeliveryStatus, WebhookEvent } from '../generated/prisma/client'
import type { WebhookPayload } from './webhookMessage'
import { getCheckErrorMessage } from './checkErrorMessage.ts'

export type DeliveryOutcome = 'delivered' | 'retry' | 'failed'

export interface WebhookResult {
    outcome: DeliveryOutcome
    statusCode: number | null
    error: string | null
}

export type WebhookAttempt = { statusCode: number } | { error: string }

interface DeliveryUpdate {
    status: DeliveryStatus
    responseStatus: number | null
    errorMessage: string | null
    deliveredAt: Date | null
}

interface DeliveryStore {
    // webhookUrl is null when the webhook is turned off
    find(id: string): Promise<{
        status: DeliveryStatus
        attempts: number
        event: WebhookEvent
        payload: WebhookPayload
        webhookUrl: string | null
    } | null>
    // Counts a try, and is false when another worker was faster
    claim(id: string, attempts: number): Promise<boolean>
    // Changes only a pending delivery
    save(id: string, update: DeliveryUpdate): Promise<void>
}

interface DeliveryProcessorOptions {
    store: DeliveryStore
    send(url: string, event: WebhookEvent, payload: WebhookPayload): Promise<WebhookResult>
}

const MAX_ATTEMPTS = 5
const UNREACHABLE = 'Could not reach the webhook'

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

export function getDeliveryError(attempt: WebhookAttempt): string {
    if ('statusCode' in attempt) return `The webhook answered with HTTP ${attempt.statusCode}`

    if (attempt.error === 'Invalid URL protocol') return 'The webhook URL must start with https://'

    const message = getCheckErrorMessage(attempt.error)

    return message === null || message === 'The check failed' ? UNREACHABLE : message
}

const failed = (errorMessage: string, responseStatus: number | null = null): DeliveryUpdate =>
    ({ status: 'FAILED', responseStatus, errorMessage, deliveredAt: null })

export function createDeliveryProcessor({ store, send }: DeliveryProcessorOptions) {
    // Final results of real requests that the database did not accept yet. The next try saves them instead of sending again.
    const unsaved = new Map<string, DeliveryUpdate>()

    async function finish(id: string, update: DeliveryUpdate) {
        unsaved.set(id, update)
        await store.save(id, update)
        unsaved.delete(id)
    }

    async function deliver(id: string, isLastJobAttempt: boolean) {
        const delivery = await store.find(id)

        if (delivery?.status !== 'PENDING') return

        const { attempts, event, payload, webhookUrl } = delivery

        if (!webhookUrl) return store.save(id, failed('Webhook is turned off'))
        if (attempts >= MAX_ATTEMPTS) return store.save(id, failed(UNREACHABLE))
        if (!await store.claim(id, attempts)) return

        const { outcome, statusCode, error } = await send(webhookUrl, event, payload)

        if (outcome === 'delivered') {
            return finish(id, {
                status: 'DELIVERED',
                responseStatus: statusCode,
                errorMessage: null,
                deliveredAt: new Date()
            })
        }

        const update = failed(error ?? UNREACHABLE, statusCode)

        if (outcome === 'failed' || isLastJobAttempt || attempts + 1 >= MAX_ATTEMPTS) return finish(id, update)

        await store.save(id, { ...update, status: 'PENDING' })

        throw new Error('The webhook will be tried again')
    }

    return async (id: string, { isLast }: { isLast: boolean }): Promise<void> => {
        const result = unsaved.get(id)

        if (result) return finish(id, result)

        try {
            await deliver(id, isLast)
        } catch (error: unknown) {
            // Left pending, the scan would queue the delivery again
            if (!isLast || unsaved.has(id)) throw error

            await store.save(id, failed(UNREACHABLE))
        }
    }
}
