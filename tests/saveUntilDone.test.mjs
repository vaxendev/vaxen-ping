import test from 'node:test'
import assert from 'node:assert/strict'
import { saveUntilDone } from '../server/utils/saveUntilDone.ts'

test('A save is repeated until it works', async () => {
    const logs = []
    let calls = 0

    await saveUntilDone(async () => {
        calls++
        if (calls < 3) throw new Error('secret')
    }, { retryMs: 1, log: message => logs.push(message) })

    assert.equal(calls, 3)
    assert.equal(logs.length, 1)
    assert.doesNotMatch(logs[0], /secret/)
})
