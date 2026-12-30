import type { WebhookEvent } from '../generated/prisma/client'

export type WebhookProvider = 'discord' | 'slack' | 'generic'
export type WebhookMessageEvent = WebhookEvent | 'TEST'

export interface WebhookPayload {
    endpoint: { id: string, name: string, url: string, method: string }
    check: {
        status: string
        previousStatus: string
        statusCode: number | null
        responseTime: number | null
        error: string | null
        checkedAt: string
        downtimeMs?: number
        thresholdMs?: number
    }
}

const TEST_TITLE = 'API Monitor test message'
const TEST_DESCRIPTION = 'Webhook notifications are working.'

const events = {
    ENDPOINT_OFFLINE: { name: 'endpoint.offline', suffix: ' is down', color: 0xef4444 },
    ENDPOINT_RECOVERED: { name: 'endpoint.recovered', suffix: ' is back up', color: 0x22c55e },
    ENDPOINT_SLOW: { name: 'endpoint.slow', suffix: ' is slow', color: 0xeab308 },
    TEST: { name: 'test', suffix: '', color: 0x71717a }
}

export function getWebhookProvider(url: string): WebhookProvider {
    const { hostname, pathname } = new URL(url)

    if (/^(.+\.)?discord(app)?\.com$/.test(hostname) && pathname.startsWith('/api/webhooks/')) return 'discord'

    return hostname === 'hooks.slack.com' ? 'slack' : 'generic'
}

function truncate(value: string, max: number) {
    if (value.length <= max) return value

    // Leaves out half of a surrogate pair at the end
    return `${value.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, '')}…`
}

const escapeSlack = (value: string) =>
    value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

function slackText(value: string, max: number) {
    const escaped = escapeSlack(value)

    return escaped.length <= max
        ? escaped
        : truncate(escaped, max).replace(/&[a-z]*…$/, '…')
}

function formatDuration(ms: number) {
    const seconds = Math.max(0, Math.floor(ms / 1000))
    const parts: [number, string][] = [
        [Math.floor(seconds / 86_400), 'd'],
        [Math.floor(seconds / 3600) % 24, 'h'],
        [Math.floor(seconds / 60) % 60, 'm'],
        [seconds % 60, 's']
    ]
    const first = parts.findIndex(([value]) => value > 0)

    if (first === -1) return '0s'

    return parts.slice(first, first + 2)
        .filter(([value]) => value > 0)
        .map(([value, unit]) => `${value}${unit}`)
        .join(' ')
}

function getFields({ error, statusCode, responseTime, thresholdMs, downtimeMs }: WebhookPayload['check']) {
    const fields: { name: string, value: string }[] = []

    if (error) fields.push({ name: 'Reason', value: error })
    if (statusCode !== null) fields.push({ name: 'Status code', value: String(statusCode) })
    if (responseTime !== null) {
        const threshold = thresholdMs === undefined ? '' : ` (threshold ${thresholdMs} ms)`

        fields.push({ name: 'Response time', value: `${responseTime} ms${threshold}` })
    }
    if (downtimeMs !== undefined) fields.push({ name: 'Downtime', value: formatDuration(downtimeMs) })

    return fields
}

export function buildWebhookMessage(
    provider: WebhookProvider,
    event: WebhookMessageEvent,
    payload: WebhookPayload | null,
    sentAt: Date
): object {
    const { name, suffix, color } = events[event]

    if (provider === 'generic') {
        return {
            event: name,
            endpoint: payload?.endpoint ?? null,
            check: payload?.check ?? null,
            sentAt: sentAt.toISOString()
        }
    }

    const getTitle = (cut: (value: string, max: number) => string, max: number) => payload
        ? cut(payload.endpoint.name, max - suffix.length) + suffix
        : TEST_TITLE
    const url = payload && new URL(payload.endpoint.url).href
    const description = payload
        ? `${payload.endpoint.method} ${url}`
        : TEST_DESCRIPTION
    const fields = payload ? getFields(payload.check) : []

    if (provider === 'discord') {
        return {
            embeds: [{
                title: getTitle(truncate, 256),
                description: truncate(description, 4096),
                ...(url && url.length <= 2048 ? { url } : {}),
                color,
                fields: fields.map(field => ({
                    name: field.name,
                    value: truncate(field.value, 1024),
                    inline: true
                })),
                timestamp: payload?.check.checkedAt ?? sentAt.toISOString()
            }],
            allowed_mentions: { parse: [] }
        }
    }

    const title = getTitle(slackText, 150)

    return {
        text: title,
        blocks: [
            { type: 'header', text: { type: 'plain_text', text: title } },
            { type: 'section', text: { type: 'mrkdwn', text: slackText(description, 3000) } },
            ...(fields.length
                ? [{
                    type: 'section',
                    fields: fields.map(field => ({
                        type: 'mrkdwn',
                        text: `*${field.name}*\n${slackText(field.value, 1900)}`
                    }))
                }]
                : [])
        ]
    }
}
