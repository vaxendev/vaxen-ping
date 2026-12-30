import test from 'node:test'
import assert from 'node:assert/strict'
import { getEmailFilter } from '../server/utils/emailFilter.ts'

test('Ignores case and escapes wildcards', () => {
    assert.deepEqual(getEmailFilter(' A_b@Example.com '), { equals: 'A\\_b@Example.com', mode: 'insensitive' })
    assert.equal(getEmailFilter('a%b@example.com').equals, 'a\\%b@example.com')
})
