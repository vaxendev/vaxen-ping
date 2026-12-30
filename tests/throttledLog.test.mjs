import test from 'node:test'
import assert from 'node:assert/strict'
import { createThrottledLog } from '../server/utils/throttledLog.ts'

test('Logs at most once per interval', () => {
    let now = 0
    const messages = []
    const log = createThrottledLog(60_000, message => messages.push(message), () => now)

    log('first')
    now = 59_999
    log('second')
    now = 60_000
    log('third')

    assert.deepEqual(messages, ['first', 'third'])
})
