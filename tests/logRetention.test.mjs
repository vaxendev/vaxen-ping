import test from 'node:test'
import assert from 'node:assert/strict'
import { createCleanupRun, getRetentionCutoff } from '../server/utils/logRetention.ts'

test('Cutoff is exactly 30 days before now', () => {
    assert.equal(
        getRetentionCutoff(new Date('2026-12-27T12:00:00.000Z')).toISOString(),
        '2026-11-27T12:00:00.000Z'
    )
})

test('Does not start a second run while one is active', async () => {
    let calls = 0
    let release
    const gate = new Promise(resolve => { release = resolve })
    const run = createCleanupRun(async () => { calls++; await gate; return 0 })
    const first = run()
    await run()
    assert.equal(calls, 1)
    release()
    await first
    await run()
    assert.equal(calls, 2)
})

test('Survives a database error and runs again', async () => {
    let calls = 0
    const run = createCleanupRun(async () => { calls++; throw new Error('Test error') })
    await run()
    await run()
    assert.equal(calls, 2)
})

test('Passes the retention cutoff to the delete function', async () => {
    let cutoff
    const run = createCleanupRun(async (value) => { cutoff = value; return 0 })
    const before = new Date()
    await run()
    const after = new Date()
    assert.ok(cutoff >= getRetentionCutoff(before))
    assert.ok(cutoff <= getRetentionCutoff(after))
})
