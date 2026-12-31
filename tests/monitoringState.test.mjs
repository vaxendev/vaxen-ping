import test from 'node:test'
import assert from 'node:assert/strict'
import { getMonitoringState } from '../app/utils/monitoringState.ts'

const now = Date.parse('2026-12-30T12:00:00.000Z')
const ago = seconds => new Date(now - seconds * 1000).toISOString()

const endpoint = ({ checked = 10, updated = checked, ...values } = {}) => ({
    isPaused: false,
    interval: 30,
    lastCheckAt: checked === null ? null : ago(checked),
    updatedAt: ago(updated),
    ...values
})

test('Without endpoints the state is empty', () => {
    assert.equal(getMonitoringState([], now), 'empty')
})

test('Only paused endpoints give paused, however old their last check is', () => {
    assert.equal(getMonitoringState([endpoint({ isPaused: true, checked: 9999 })], now), 'paused')
})

test('A check may be up to 60 seconds late', () => {
    assert.equal(getMonitoringState([endpoint({ checked: 90 })], now), 'active')
    assert.equal(getMonitoringState([endpoint(), endpoint({ checked: 91 })], now), 'delayed')
})

test('A paused endpoint does not delay the active ones', () => {
    assert.equal(getMonitoringState([endpoint(), endpoint({ isPaused: true, checked: 9999 })], now), 'active')
})

test('An endpoint that was never checked counts from its last change', () => {
    assert.equal(getMonitoringState([endpoint({ checked: null, updated: 90 })], now), 'active')
    assert.equal(getMonitoringState([endpoint({ checked: null, updated: 91 })], now), 'delayed')
})

test('An endpoint that was just resumed is not late', () => {
    assert.equal(getMonitoringState([endpoint({ checked: 9999, updated: 2 })], now), 'active')
})

test('A failed fetch hides what the kept data would say', () => {
    assert.equal(getMonitoringState([endpoint()], now, true), 'unreachable')
    assert.equal(getMonitoringState([endpoint({ isPaused: true })], now, true), 'unreachable')
    assert.equal(getMonitoringState([endpoint()], now, false), 'active')
})
