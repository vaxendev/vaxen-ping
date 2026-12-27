import test from 'node:test'
import assert from 'node:assert/strict'
import { canAddEndpoint, isEndpointLimitReached } from '../app/utils/endpointLimit.ts'

test('Nothing can be added while no data has loaded', () => {
    assert.equal(canAddEndpoint(undefined, 10), false)
    assert.equal(isEndpointLimitReached(undefined, 10), false)
    assert.equal(isEndpointLimitReached(undefined, 0), false)
})

test('Endpoints can be added below the limit', () => {
    assert.equal(canAddEndpoint([], 2), true)
    assert.equal(canAddEndpoint([{}], 2), true)
    assert.equal(isEndpointLimitReached([{}], 2), false)
})

test('Nothing can be added at or above the limit', () => {
    for (const endpoints of [[{}, {}], [{}, {}, {}]]) {
        assert.equal(canAddEndpoint(endpoints, 2), false)
        assert.equal(isEndpointLimitReached(endpoints, 2), true)
    }
})
