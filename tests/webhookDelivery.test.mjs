import test from 'node:test'
import assert from 'node:assert/strict'
import {
    createDeliveryProcessor,
    getDeliveryError,
    getDeliveryOutcome,
    getNewDeliveries,
    getRetryAfterMs,
    getRetryDelay
} from '../server/utils/webhookDelivery.ts'
import { sendWebhook } from '../server/services/webhooks.ts'

const url = 'https://example.com/hook/secret'

const delivered = { outcome: 'delivered', statusCode: 204, error: null }
const refused = { outcome: 'retry', statusCode: 500, error: 'The webhook answered with HTTP 500' }
const rejected = { outcome: 'failed', statusCode: 404, error: 'The webhook answered with HTTP 404' }

async function deliver({ result, attempts = 1, failingSaves = 0 }) {
    const delivery = { id: 'd1', attempts, event: 'ENDPOINT_OFFLINE', payload: {}, webhookUrl: url }
    const sent = []
    const saves = []

    await createDeliveryProcessor({
        async send(...args) {
            sent.push(args)
            if (result instanceof Error) throw result
            return result
        },
        async save(saved, update) {
            assert.equal(saved, delivery)
            saves.push(update)
            if (saves.length <= failingSaves) throw new Error('Database is down')
        },
        saveRetryMs: 1
    })(delivery)

    assert.deepEqual(sent, [[url, 'ENDPOINT_OFFLINE', {}]])

    return saves
}

test('The answer decides between delivered, retry and failed', () => {
    for (const [statusCode, outcome] of [
        [200, 'delivered'], [204, 'delivered'],
        [408, 'retry'], [429, 'retry'], [500, 'retry'], [503, 'retry'],
        [301, 'failed'], [400, 'failed'], [401, 'failed'], [404, 'failed']
    ]) {
        assert.equal(getDeliveryOutcome({ statusCode }), outcome, String(statusCode))
    }
})

test('Network errors are retried, blocked addresses are not', () => {
    for (const error of ['fetch failed', 'Request timeout', 'getaddrinfo ENOTFOUND x.invalid']) {
        assert.equal(getDeliveryOutcome({ error }), 'retry', error)
    }

    for (const error of [
        'IP address is not allowed', 'URL port is not allowed', 'URL credentials are not allowed',
        'Invalid URL protocol', 'Invalid URL'
    ]) {
        assert.equal(getDeliveryOutcome({ error }), 'failed', error)
    }
})

test('Error texts are safe to show', () => {
    assert.equal(getDeliveryError({ statusCode: 404 }), 'The webhook answered with HTTP 404')
    assert.equal(getDeliveryError({ error: `connect failed ${url}` }), 'Could not reach the webhook')
    assert.equal(getDeliveryError({ error: 'Request timeout' }), 'The request timed out')
    assert.equal(getDeliveryError({ error: 'Invalid URL protocol' }), 'The webhook URL must start with https://')
})

test('A refused address is described as a webhook and not as a check', () => {
    for (const [error, message] of [
        ['IP address is not allowed', 'Local and private addresses cannot be used'],
        ['URL port is not allowed', 'Only ports 80 and 443 can be used'],
        ['URL credentials are not allowed', 'URLs with a username or password cannot be used']
    ]) {
        assert.equal(getDeliveryError({ error }), message)
    }
})

test('A webhook is sent as JSON over https with a time limit', async () => {
    const calls = []
    const result = await sendWebhook(url, 'TEST', null, async (...args) => {
        calls.push(args)
        return { statusCode: 200 }
    })

    assert.deepEqual(result, { outcome: 'delivered', statusCode: 200, error: null })
    assert.equal(calls.length, 1)

    const [target, { body, ...options }] = calls[0]

    assert.equal(target, url)
    assert.deepEqual(options, {
        method: 'POST',
        timeoutMs: 10_000,
        httpsOnly: true,
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'vaxen-ping' }
    })
    assert.equal(JSON.parse(body).event, 'test')
})

test('A failed send gives a safe error', async () => {
    const send = error => sendWebhook(url, 'TEST', null, async () => { throw error })

    assert.deepEqual(await send(new Error(`boom ${url}`)), {
        outcome: 'retry', statusCode: null, error: 'Could not reach the webhook'
    })
    assert.deepEqual(await send(new DOMException('aborted', 'TimeoutError')), {
        outcome: 'retry', statusCode: null, error: 'The request timed out'
    })
    assert.deepEqual(await sendWebhook(url, 'TEST', null, async () => ({ statusCode: 404 })), {
        outcome: 'failed', statusCode: 404, error: 'The webhook answered with HTTP 404'
    })
})

test('Local, private and http targets are blocked by the real request function', async () => {
    for (const target of ['https://localhost/x', 'https://127.0.0.1/x', 'https://10.0.0.1/x', 'https://[::1]/x', 'http://example.com/x']) {
        const result = await sendWebhook(target, 'TEST', null)

        assert.equal(result.outcome, 'failed', target)
        assert.ok(!result.error.includes(target))
    }
})

test('A delivered webhook is saved as delivered', async () => {
    assert.deepEqual(await deliver({ result: delivered }), [
        { status: 'DELIVERED', responseStatus: 204, errorMessage: null, retryInMs: null }
    ])
})

test('A failed try waits 10, 20, 40 and 80 seconds, the fifth ends', async () => {
    for (const [index, retryInMs] of [10_000, 20_000, 40_000, 80_000].entries()) {
        assert.deepEqual(await deliver({ result: refused, attempts: index + 1 }), [
            { status: 'PENDING', responseStatus: 500, errorMessage: refused.error, retryInMs }
        ])
    }

    assert.deepEqual(await deliver({ result: refused, attempts: 5 }), [
        { status: 'FAILED', responseStatus: 500, errorMessage: refused.error, retryInMs: null }
    ])
})

test('A final answer fails after one try', async () => {
    assert.deepEqual(await deliver({ result: rejected }), [
        { status: 'FAILED', responseStatus: 404, errorMessage: rejected.error, retryInMs: null }
    ])
})

test('An unexpected error counts as unreachable', async (t) => {
    const log = t.mock.method(console, 'error', () => {})

    assert.deepEqual(await deliver({ result: new Error(`boom ${url}`) }), [
        { status: 'PENDING', responseStatus: null, errorMessage: 'Could not reach the webhook', retryInMs: 10_000 }
    ])
    assert.equal(log.mock.callCount(), 0)
})

test('A result that could not be saved is saved later, not sent again', async (t) => {
    t.mock.method(console, 'error', () => {})

    const update = { status: 'DELIVERED', responseStatus: 204, errorMessage: null, retryInMs: null }

    assert.deepEqual(await deliver({ result: delivered, failingSaves: 2 }), [update, update, update])
})

test('Retry-After is read as seconds or as an HTTP date', () => {
    const now = Date.parse('2026-12-30T12:00:00.000Z')

    for (const [header, expected] of [
        ['30', 30_000],
        ['0', 0],
        ['Wed, 30 Dec 2026 12:02:00 GMT', 120_000],
        ['Wed, 30 Dec 2026 11:00:00 GMT', 0],
        ['86400', 900_000],
        ['Thu, 31 Dec 2026 12:00:00 GMT', 900_000],
        ['9'.repeat(400), 900_000],
        [null, 0], ['', 0], ['-5', 0], ['soon', 0], ['2026', 900_000], ['GMT', 0]
    ]) {
        assert.equal(getRetryAfterMs(header, now), expected, String(header))
    }
})

test('The next try waits for the larger of the backoff and Retry-After', async () => {
    assert.equal(getRetryDelay(1, 60_000), 60_000)
    assert.equal(getRetryDelay(4, 60_000), 80_000)

    const [update] = await deliver({ result: { ...refused, statusCode: 429, retryAfterMs: 60_000 } })

    assert.equal(update.retryInMs, 60_000)
})

test('Retry-After counts only for HTTP 429', async () => {
    const send = statusCode => sendWebhook(url, 'TEST', null, async () => ({ statusCode, retryAfter: '60' }))

    assert.equal((await send(429)).retryAfterMs, 60_000)
    assert.equal((await send(503)).retryAfterMs, undefined)
    assert.equal((await send(200)).retryAfterMs, undefined)
})

test('A user with 50 waiting deliveries gets no more of them', () => {
    const waiting = event => ({ event, status: 'PENDING', errorMessage: null })
    const refused = event => ({ event, status: 'FAILED', errorMessage: 'Too many notifications are waiting' })
    const events = ['ENDPOINT_RECOVERED', 'ENDPOINT_SLOW']

    assert.deepEqual(getNewDeliveries(events, 0), events.map(waiting))
    assert.deepEqual(getNewDeliveries(events, 49), [waiting(events[0]), refused(events[1])])
    assert.deepEqual(getNewDeliveries(events, 50), events.map(refused))
    assert.deepEqual(getNewDeliveries(events, 55), events.map(refused))
})
