import test from 'node:test'
import assert from 'node:assert/strict'
import { getErrorName } from '../server/utils/errorName.ts'

test('Only the name of an error is logged', () => {
    assert.equal(getErrorName(new TypeError('postgresql://user:password@host')), 'TypeError')
    assert.equal(getErrorName('postgresql://user:password@host'), 'Unknown error')
})
