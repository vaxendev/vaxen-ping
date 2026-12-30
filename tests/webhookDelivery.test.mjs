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
const attempt = (number, isLast = number === 5) => ({ number, isLast })

const delivered = { outcome: 'delivered', statusCode: 204, error: null }
const refused = { outcome: 'retry', statusCode: 500, error: 'The webhook answered with HTTP 500' }
const rejected = { outcome: 'failed', statusCode: 404, error: 'The webhook answered with HTTP 404' }

function setup({ row = {}, results = [delivered] } = {}) {
    const state = {
        row: row && { status: 'PENDING', attempts: 0, event: 'ENDPOINT_OFFLINE', payload: {}, webhookUrl: url, ...row },
        sent: 0,
        failingSaves: 0,
        failingFinds: 0
    }

    const run = createDeliveryProcessor({
        store: {
            async find() {
                if (state.failingFinds-- > 0) throw new Error('Database is down')
                return state.row && { ...state.row }
            },
            async claim(_id, attempts) {
                if (state.row.status !== 'PENDING' || state.row.attempts !== attempts) return false
                state.row.attempts++
                return true
            },
            async save(_id, result) {
                if (state.failingSaves-- > 0) throw new Error('Database is down')
                if (state.row?.status === 'PENDING') Object.assign(state.row, result)
            }
        },
        async send() {
            const result = results[Math.min(state.sent++, results.length - 1)]

            if (result instanceof Error) throw result
            return result
        }
    })

    return { state, run: attempt => run('d1', attempt) }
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
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'api-monitor' }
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

test('A delivered webhook is sent once', async () => {
    const { state, run } = setup()

    await run(attempt(1))
    await run(attempt(1))

    assert.equal(state.sent, 1)
    assert.equal(state.row.status, 'DELIVERED')
    assert.equal(state.row.attempts, 1)
    assert.equal(state.row.responseStatus, 204)
    assert.equal(state.row.errorMessage, null)
    assert.ok(state.row.deliveredAt instanceof Date)
})

test('Five failed tries end as FAILED', async () => {
    const { state, run } = setup({ results: [refused] })

    for (let number = 1; number <= 4; number++) {
        await assert.rejects(run(attempt(number)))
        assert.equal(state.row.status, 'PENDING')
        assert.equal(state.row.attempts, number)
        assert.equal(state.row.errorMessage, refused.error)
    }

    await run(attempt(5))

    assert.equal(state.row.status, 'FAILED')
    assert.equal(state.row.attempts, 5)
    assert.equal(state.row.responseStatus, 500)
    assert.equal(state.row.deliveredAt, null)
    assert.equal(state.sent, 5)
})

test('A final answer fails after one try', async () => {
    const { state, run } = setup({ results: [rejected] })

    await run(attempt(1))

    assert.equal(state.row.status, 'FAILED')
    assert.equal(state.row.attempts, 1)
    assert.equal(state.row.responseStatus, 404)
})

test('A webhook that was turned off fails without a request', async () => {
    const { state, run } = setup({ row: { webhookUrl: null } })

    await run(attempt(1))

    assert.equal(state.sent, 0)
    assert.equal(state.row.status, 'FAILED')
    assert.equal(state.row.errorMessage, 'Webhook is turned off')
})

test('A missing or finished delivery is ignored', async () => {
    for (const row of [null, { status: 'DELIVERED' }, { status: 'FAILED' }]) {
        const { state, run } = setup({ row })

        await run(attempt(1))
        assert.equal(state.sent, 0)
    }
})

test('Tries are counted across jobs, so a delivery that is queued again still ends', async () => {
    const { state, run } = setup({ row: { attempts: 4 }, results: [refused] })

    await run(attempt(1))
    assert.equal(state.row.status, 'FAILED')

    const crashed = setup({ row: { attempts: 5 } })

    await crashed.run(attempt(1))
    assert.equal(crashed.state.sent, 0)
    assert.equal(crashed.state.row.status, 'FAILED')
})

test('An unexpected error on the last try ends as FAILED', async () => {
    const sending = setup({ row: { attempts: 2 }, results: [new Error(`boom ${url}`)] })

    await sending.run(attempt(5))
    assert.equal(sending.state.row.status, 'FAILED')
    assert.equal(sending.state.row.errorMessage, 'Could not reach the webhook')

    const reading = setup()

    reading.state.failingFinds = 1
    await reading.run(attempt(5))
    assert.equal(reading.state.row.status, 'FAILED')
})

test('A sent webhook whose result could not be saved is saved later, not sent again', async () => {
    const { state, run } = setup()

    state.failingSaves = 2
    await assert.rejects(run(attempt(4)))
    await assert.rejects(run(attempt(5)))
    assert.equal(state.row.status, 'PENDING')

    await run(attempt(1))
    assert.equal(state.sent, 1)
    assert.equal(state.row.status, 'DELIVERED')
})

test('The same delivery processed twice at the same time is sent once', async () => {
    const { state, run } = setup()

    await Promise.all([run(attempt(1)), run(attempt(1))])
    assert.equal(state.sent, 1)
    assert.equal(state.row.status, 'DELIVERED')
})

test('A delivery that no try could read or save is really sent once the database is back', async () => {
    const { state, run } = setup()

    state.failingFinds = 5
    state.failingSaves = 1
    for (let number = 1; number <= 5; number++) {
        await assert.rejects(run(attempt(number)))
    }
    assert.equal(state.sent, 0)
    assert.equal(state.row.status, 'PENDING')

    await run(attempt(1))
    assert.equal(state.sent, 1)
    assert.equal(state.row.status, 'DELIVERED')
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
    const { run } = setup({ results: [{ ...refused, statusCode: 429, retryAfterMs: 60_000 }] })
    const error = await run(attempt(1)).catch(error => error)

    assert.equal(getRetryDelay(1, error), 60_000)
    assert.equal(getRetryDelay(4, error), 80_000)
    assert.deepEqual([1, 2, 3, 4].map(tries => getRetryDelay(tries, new Error('Database is down'))), [
        10_000, 20_000, 40_000, 80_000
    ])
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
