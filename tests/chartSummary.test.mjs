import test from 'node:test'
import assert from 'node:assert/strict'
import { getResponseTimeSummary } from '../app/utils/chartSummary.ts'

test('The summary names the range and the latest value', () => {
    assert.equal(
        getResponseTimeSummary([120, 40, 300, 80]),
        'Response time between 40 and 300 ms, latest 80 ms'
    )
})
