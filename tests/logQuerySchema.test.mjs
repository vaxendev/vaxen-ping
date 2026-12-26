import test from 'node:test'
import assert from 'node:assert/strict'
import { endpointLogsQuerySchema, escapeLike, logsQuerySchema, seriesQuerySchema } from '../server/utils/logQuerySchema.ts'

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

test('Applies list defaults', () => {
    assert.deepEqual(logsQuerySchema.parse({}), { page: 1, pageSize: 25, status: 'all', range: 1440, search: '' })
    assert.deepEqual(endpointLogsQuerySchema.parse({}), { page: 1, pageSize: 25, status: 'all' })
})

test('Converts query strings', () => {
    assert.deepEqual(
        logsQuerySchema.parse({ page: '3', pageSize: '200', status: 'OFFLINE', range: '0', search: '  Api ' }),
        { page: 3, pageSize: 200, status: 'OFFLINE', range: 0, search: 'Api' }
    )
})

for (const query of [
    { page: '0' }, { page: '1.5' }, { page: 'x' }, { page: '1000001' }, { page: ['1', '2'] },
    { pageSize: '0' }, { pageSize: '201' }, { status: 'online' }, { status: 'PENDING' },
    { range: '45' }, { search: 'a'.repeat(201) }, { search: 'a\0b' }
]) {
    test(`Rejects ${JSON.stringify(query).slice(0, 40)}`, () => {
        assert.equal(logsQuerySchema.safeParse(query).success, false)
    })
}

test('The checks table can filter pending checks', () => {
    assert.equal(endpointLogsQuerySchema.parse({ status: 'PENDING' }).status, 'PENDING')
})

test('escapeLike escapes wildcards', () => {
    assert.equal(escapeLike('a%b_c\\d'), 'a\\%b\\_c\\\\d')
})
