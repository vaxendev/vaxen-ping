import test from 'node:test'
import assert from 'node:assert/strict'
import { sampleAlerts, sampleEndpoints } from '../app/utils/landingSample.ts'
import { getCheckErrorMessage } from '../server/utils/checkErrorMessage.ts'
import { buildWebhookMessage } from '../server/utils/webhookMessage.ts'

test('The sample list has four example.com endpoints and one is offline', () => {
    assert.equal(sampleEndpoints.length, 4)
    assert.equal(sampleEndpoints.filter(({ status }) => status === 'OFFLINE').length, 1)

    for (const { url } of sampleEndpoints) {
        assert.match(new URL(url).hostname, /^(.+\.)?example\.com$/)
    }
})

test('The sample figures fit together', () => {
    for (const { status, responseTime, history, uptime, blocks } of sampleEndpoints) {
        assert.equal(blocks.length, 24)
        assert.equal(history.length, 12)
        assert.equal(history.at(-1), responseTime)
        assert.equal(uptime.total, 1440)
        assert.equal(uptime.online === uptime.total, !blocks.includes('offline'))
        assert.equal(blocks.at(-1), status === 'OFFLINE' ? 'offline' : 'online')
    }
})

test('The sample alerts match what the server sends', () => {
    const offline = sampleEndpoints.find(({ status }) => status === 'OFFLINE')
    const endpoint = { id: 'e1', name: offline.name, url: offline.url, method: 'GET' }
    const checkedAt = '2026-12-30T10:00:00.000Z'
    const checks = {
        offline: ['ENDPOINT_OFFLINE', {
            status: 'OFFLINE',
            previousStatus: 'ONLINE',
            statusCode: null,
            responseTime: offline.responseTime,
            error: getCheckErrorMessage('Request timeout'),
            checkedAt
        }],
        recovered: ['ENDPOINT_RECOVERED', {
            status: 'ONLINE',
            previousStatus: 'OFFLINE',
            statusCode: 200,
            responseTime: 184,
            error: null,
            checkedAt,
            downtimeMs: 720_000
        }]
    }

    for (const [key, [event, check]] of Object.entries(checks)) {
        const { embeds: [embed] } = buildWebhookMessage('discord', event, { endpoint, check }, new Date(checkedAt))

        assert.deepEqual(sampleAlerts[key], {
            title: embed.title,
            request: embed.description,
            fields: embed.fields.map(({ name, value }) => ({ name, value }))
        })
    }
})
