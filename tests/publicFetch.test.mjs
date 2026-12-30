import test from 'node:test'
import assert from 'node:assert/strict'
import { Agent, MockAgent } from 'undici'
import { publicFetch } from '../server/utils/publicFetch.ts'

test('Private addresses are refused', async () => {
    await assert.rejects(
        publicFetch('https://127.0.0.1/', { method: 'GET', timeoutMs: 1000 }),
        { message: 'IP address is not allowed' }
    )
})

test('Plain http is refused when only https is allowed', async () => {
    await assert.rejects(
        publicFetch('http://example.com/', { method: 'POST', timeoutMs: 1000, httpsOnly: true }),
        { message: 'Invalid URL protocol' }
    )
})

test('A received answer survives an error while the connection is closed', async (t) => {
    const mockAgent = new MockAgent()

    mockAgent.disableNetConnect()
    const pool = mockAgent.get('https://8.8.8.8')

    t.mock.method(Agent.prototype, 'dispatch', (options, handler) => pool.dispatch(options, handler))
    const request = () => {
        pool.intercept({ path: '/hook', method: 'POST' }).reply(200, 'ok')

        return publicFetch('https://8.8.8.8/hook', { method: 'POST', timeoutMs: 1000, body: '{}' })
    }

    assert.deepEqual(await request(), { statusCode: 200, retryAfter: null })

    const cancel = t.mock.method(ReadableStream.prototype, 'cancel', async () => { throw new Error('cancel failed') })

    assert.deepEqual(await request(), { statusCode: 200, retryAfter: null })
    assert.equal(cancel.mock.callCount(), 1)
    cancel.mock.restore()

    const destroy = t.mock.method(Agent.prototype, 'destroy', async () => { throw new Error('destroy failed') })

    assert.deepEqual(await request(), { statusCode: 200, retryAfter: null })
    assert.equal(destroy.mock.callCount(), 1)
})

test('The Retry-After header is returned', async (t) => {
    const mockAgent = new MockAgent()

    mockAgent.disableNetConnect()
    const pool = mockAgent.get('https://8.8.8.8')

    pool.intercept({ path: '/hook', method: 'POST' }).reply(429, '', { headers: { 'Retry-After': '30' } })
    t.mock.method(Agent.prototype, 'dispatch', (options, handler) => pool.dispatch(options, handler))

    assert.deepEqual(await publicFetch('https://8.8.8.8/hook', { method: 'POST', timeoutMs: 1000 }), {
        statusCode: 429,
        retryAfter: '30'
    })
})
