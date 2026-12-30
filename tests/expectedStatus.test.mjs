import test from 'node:test'
import assert from 'node:assert/strict'
import { expectedStatusPattern, isExpectedStatus } from '../shared/utils/expectedStatus.ts'

test('Status codes are compared with the expected status', () => {
    const cases = [
        [200, '2xx-3xx', true], [302, '2xx-3xx', true], [404, '2xx-3xx', false],
        [302, '2xx', false], [204, '2xx', true],
        [401, '401', true], [200, '401', false]
    ]

    for (const [code, expected, result] of cases) {
        assert.equal(isExpectedStatus(code, expected), result, `${code} ${expected}`)
    }
})

test('Only the ranges and codes from 200 to 599 are valid', () => {
    for (const value of ['2xx-3xx', '2xx', '200', '404', '599']) {
        assert.ok(expectedStatusPattern.test(value), value)
    }

    for (const value of ['', '199', '600', '20', '2000', '3xx', '2xx-3xx ', '200,201']) {
        assert.ok(!expectedStatusPattern.test(value), value)
    }
})
