import test from 'node:test'
import assert from 'node:assert/strict'
import { getDisplayStatus, getLatestCheck, getNoChartReason, getUptimeColor } from '../app/utils/endpointStatus.ts'

test('A paused endpoint shows paused whatever its last result was', () => {
    assert.equal(getDisplayStatus({ status: 'ONLINE', isPaused: true }), 'PAUSED')
    assert.equal(getDisplayStatus({ status: 'PENDING', isPaused: true }), 'PAUSED')
})

test('An active endpoint shows its status', () => {
    assert.equal(getDisplayStatus({ status: 'ONLINE' }), 'ONLINE')
    assert.equal(getDisplayStatus({ status: 'PENDING' }), 'PENDING')
    assert.equal(getDisplayStatus({ status: 'OFFLINE', isPaused: false }), 'OFFLINE')
})

test('A pending endpoint has no latest check, because the old one was for another target', () => {
    const latest = { statusCode: 200, responseTime: 80 }

    assert.equal(getLatestCheck('PENDING', latest), null)
    assert.equal(getLatestCheck('ONLINE', latest), latest)
    assert.equal(getLatestCheck('OFFLINE', undefined), null)
})

test('An offline endpoint that answered shows its status code instead of the chart', () => {
    assert.equal(getNoChartReason('OFFLINE', 404), 'HTTP 404')
    assert.equal(getNoChartReason('OFFLINE', null), 'No response')
    assert.equal(getNoChartReason('PAUSED', 404), 'Not checked while paused')
    assert.equal(getNoChartReason('PENDING', null), 'Waiting for check')
})

test('Uptime is only green when nearly every check succeeded', () => {
    assert.equal(getUptimeColor({ online: 100, total: 100 }), 'text-green-500')
    assert.equal(getUptimeColor({ online: 99, total: 100 }), 'text-green-500')
    assert.equal(getUptimeColor({ online: 98, total: 100 }), 'text-yellow-500')
    assert.equal(getUptimeColor({ online: 89, total: 100 }), 'text-red-500')
    assert.equal(getUptimeColor({ online: 0, total: 5 }), 'text-red-500')
    assert.equal(getUptimeColor({ online: 0, total: 0 }), 'text-muted')
})
