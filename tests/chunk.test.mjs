import test from 'node:test'
import assert from 'node:assert/strict'
import { chunk, sendInChunks } from '../app/utils/chunk.ts'

const ids = Array.from({ length: 250 }, (_, index) => `id-${index}`)

test('A list is split into parts of the given size', () => {
    const parts = chunk(ids, 100)

    assert.deepEqual(parts.map(part => part.length), [100, 100, 50])
    assert.deepEqual(parts.flat(), ids)
    assert.deepEqual(chunk([], 100), [])
})

test('Every id is sent once and the counts are added up', async () => {
    const sent = []
    const result = await sendInChunks(ids, async (part) => {
        sent.push(...part)
        return { count: part.length }
    })

    assert.deepEqual(sent, ids)
    assert.deepEqual(result, { count: 250, failedIds: [], error: undefined })
})

test('A failed part does not stop the others and its ids are returned', async () => {
    const failure = new Error('down')
    const result = await sendInChunks(ids, async (part) => {
        if (part.includes('id-100')) throw failure
        return { count: part.length }
    })

    assert.equal(result.count, 150)
    assert.deepEqual(result.failedIds, ids.slice(100, 200))
    assert.equal(result.error, failure)
})

test('An ended session stops the sending and the ids left over are returned', async () => {
    const signedOut = Object.assign(new Error('Invalid session'), { statusCode: 401 })
    let calls = 0
    const result = await sendInChunks(ids, async (part) => {
        calls++
        if (part.includes('id-100')) throw signedOut
        return { count: part.length }
    })

    assert.equal(calls, 2)
    assert.equal(result.count, 100)
    assert.deepEqual(result.failedIds, ids.slice(100))
    assert.equal(result.error, signedOut)
})
