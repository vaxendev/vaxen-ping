import test from 'node:test'
import assert from 'node:assert/strict'
import { getDisplayStatus } from '../app/utils/endpointStatus.ts'

test('A paused endpoint shows paused whatever its last result was', () => {
    assert.equal(getDisplayStatus({ status: 'ONLINE', isPaused: true }), 'PAUSED')
    assert.equal(getDisplayStatus({ status: 'PENDING', isPaused: true }), 'PAUSED')
})

test('An active endpoint shows its status', () => {
    assert.equal(getDisplayStatus({ status: 'ONLINE' }), 'ONLINE')
    assert.equal(getDisplayStatus({ status: 'PENDING' }), 'PENDING')
    assert.equal(getDisplayStatus({ status: 'OFFLINE', isPaused: false }), 'OFFLINE')
})
