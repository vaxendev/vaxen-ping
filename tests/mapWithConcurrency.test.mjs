import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { mapWithConcurrency } from '../server/utils/mapWithConcurrency.ts'

const items = Array.from({ length: 12 }, (_, index) => index)

test('Keeps the order and never runs more than the limit at once', async () => {
    let running = 0
    let highest = 0

    const results = await mapWithConcurrency(items, 5, async (item) => {
        highest = Math.max(highest, ++running)
        await wait(12 - item)
        running--

        return item * 2
    })

    assert.deepEqual(results, items.map(item => item * 2))
    assert.equal(highest, 5)
})

test('Rejects when one run rejects', async () => {
    await assert.rejects(
        mapWithConcurrency(items, 5, async (item) => {
            if (item === 3) throw new Error('Failed')
        }),
        { message: 'Failed' }
    )
})

test('Handles an empty list', async () => {
    assert.deepEqual(await mapWithConcurrency([], 5, async item => item), [])
})
