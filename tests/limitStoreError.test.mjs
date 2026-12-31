import test from 'node:test'
import assert from 'node:assert/strict'
import { toUnavailableError } from '../server/utils/limitStoreError.ts'

test('A failing limit store gives a 503 and leaves a trace without details', (t) => {
    const log = t.mock.method(console, 'error', () => {})
    const failure = new TypeError('login:ip:203.0.113.7')
    const error = toUnavailableError(failure)

    toUnavailableError(failure)

    assert.equal(error.statusCode, 503)
    assert.equal(error.statusMessage, 'Service temporarily unavailable')
    assert.deepEqual(log.mock.calls.map(call => call.arguments), [
        ['[RateLimit] Could not count a request (TypeError)']
    ])
})
