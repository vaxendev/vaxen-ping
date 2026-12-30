import test from 'node:test'
import assert from 'node:assert/strict'
import { getRetentionCutoff } from '../server/utils/logRetention.ts'

test('The cutoff is the given number of days before now', () => {
    const now = new Date('2026-12-30T00:00:00Z')

    assert.equal(getRetentionCutoff(now, 7).toISOString(), '2026-12-23T00:00:00.000Z')
    assert.equal(getRetentionCutoff(now, 30).toISOString(), '2026-11-30T00:00:00.000Z')
})
