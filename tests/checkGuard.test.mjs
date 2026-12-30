import test from 'node:test'
import assert from 'node:assert/strict'
import { getCheckGuard, shouldResetCheck } from '../server/utils/checkGuard.ts'

const stored = {
    id: 'a', name: 'API', url: 'https://example.com', method: 'GET', expectedStatus: '2xx-3xx', interval: 60
}

test('A result is only saved for the target that was checked', () => {
    assert.deepEqual(getCheckGuard(stored), {
        id: 'a', url: 'https://example.com', method: 'GET', expectedStatus: '2xx-3xx'
    })
})

test('A new target resets the check', () => {
    assert.equal(shouldResetCheck(stored, { url: 'https://other.example' }), true)
    assert.equal(shouldResetCheck(stored, { method: 'HEAD' }), true)
    assert.equal(shouldResetCheck(stored, { expectedStatus: '2xx' }), true)
})

test('Other changes and unchanged values keep the check', () => {
    assert.equal(shouldResetCheck(stored, { ...stored, name: 'New' }), false)
    assert.equal(shouldResetCheck(stored, { interval: 300 }), false)
    assert.equal(shouldResetCheck(stored, {}), false)
})
