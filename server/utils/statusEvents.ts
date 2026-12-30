import type { EndpointStatus, WebhookEvent } from '../generated/prisma/client'
import type { Settings } from '#shared/utils/settings'

interface StatusChange {
    previousStatus: EndpointStatus
    status: 'ONLINE' | 'OFFLINE'
    wasSlow: boolean
    responseTime: number | null
    settings: Settings
}

export function getStatusEvents({ previousStatus, status, wasSlow, responseTime, settings }: StatusChange) {
    const isSlow = settings.notifySlow
        && status === 'ONLINE'
        && previousStatus !== 'PENDING'
        && responseTime !== null
        && responseTime >= settings.slowThresholdMs

    const events: WebhookEvent[] = []

    if (settings.webhookEnabled && settings.webhookUrl) {
        if (settings.notifyOffline && status === 'OFFLINE' && previousStatus !== 'OFFLINE') {
            events.push('ENDPOINT_OFFLINE')
        }

        if (settings.notifyRecovered && status === 'ONLINE' && previousStatus === 'OFFLINE') {
            events.push('ENDPOINT_RECOVERED')
        }

        if (isSlow && !wasSlow) {
            events.push('ENDPOINT_SLOW')
        }
    }

    return { events, isSlow }
}
