import test from 'node:test'
import assert from 'node:assert/strict'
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
