import test from 'node:test'
import assert from 'node:assert/strict'
import { seriesQuerySchema } from '../server/utils/logQuerySchema.ts'

test('Range defaults to 30 minutes', () => {
    assert.deepEqual(seriesQuerySchema.parse({}), { range: 30 })
})

test('Range accepts the five chart ranges and returns a number', () => {
    for (const range of ['30', '60', '360', '1440', '10080']) {
        assert.deepEqual(seriesQuerySchema.parse({ range }), { range: Number(range) })
    }
})

test('Range rejects other values and repeated parameters', () => {
    assert.equal(seriesQuerySchema.safeParse({ range: '45' }).success, false)
    assert.equal(seriesQuerySchema.safeParse({ range: ['30', '60'] }).success, false)
})

test('Endpoint id must be a uuid when it is given', () => {
    const endpointId = '3f0c2a52-6d0e-4c57-9f0b-0d5c8a1b7e11'

    assert.deepEqual(seriesQuerySchema.parse({ endpointId }), { range: 30, endpointId })
    assert.equal(seriesQuerySchema.safeParse({ endpointId: 'x' }).success, false)
})
