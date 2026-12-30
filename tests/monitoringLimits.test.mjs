import test from 'node:test'
import assert from 'node:assert/strict'
import { isDue } from '../server/utils/monitoringLimits.ts'

const now = Date.parse('2026-12-30T12:00:00.000Z')

test('An endpoint that was never checked is due', () => {
    assert.equal(isDue({ lastCheckAt: null, interval: 60 }, now), true)
})

test('An endpoint is due exactly one interval after its last check', () => {
    assert.equal(isDue({ lastCheckAt: new Date(now - 60_000), interval: 60 }, now), true)
    assert.equal(isDue({ lastCheckAt: new Date(now - 59_999), interval: 60 }, now), false)
})
