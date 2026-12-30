import test from 'node:test'
import assert from 'node:assert/strict'
import { abortable } from '../server/utils/abortable.ts'

// AbortSignal.timeout does not keep the process alive
const keepAlive = setInterval(() => {}, 1000)
test.after(() => clearInterval(keepAlive))

test('Rejects with the reason of the signal when the promise is too slow', async () => {
    await assert.rejects(abortable(new Promise(() => {}), AbortSignal.timeout(10)), { name: 'TimeoutError' })
})

test('Rejects at once when the signal is already aborted', async () => {
    await assert.rejects(abortable(Promise.resolve(1), AbortSignal.abort(new Error('Stopped'))), { message: 'Stopped' })
})

test('Passes the result and the error of the promise on', async () => {
    assert.equal(await abortable(Promise.resolve(1), AbortSignal.timeout(1000)), 1)
    await assert.rejects(abortable(Promise.reject(new Error('Failed')), AbortSignal.timeout(1000)), { message: 'Failed' })
})
