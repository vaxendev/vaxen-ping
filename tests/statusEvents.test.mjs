import test from 'node:test'
import assert from 'node:assert/strict'
import { getStatusEvents } from '../server/utils/statusEvents.ts'
import { defaultSettings } from '../shared/utils/settings.ts'

const settings = {
    ...defaultSettings,
    webhookEnabled: true,
    webhookUrl: 'https://example.com/hook',
    notifySlow: true
}

const run = ([previousStatus, status, wasSlow, responseTime], overrides = {}) =>
    getStatusEvents({ previousStatus, status, wasSlow, responseTime, settings: { ...settings, ...overrides } })

const cases = [
    [['PENDING', 'OFFLINE', false, 50], ['ENDPOINT_OFFLINE'], false],
    [['ONLINE', 'OFFLINE', true, 5000], ['ENDPOINT_OFFLINE'], false],
    [['OFFLINE', 'OFFLINE', false, 50], [], false],
    [['OFFLINE', 'ONLINE', false, 50], ['ENDPOINT_RECOVERED'], false],
    [['OFFLINE', 'ONLINE', false, 1000], ['ENDPOINT_RECOVERED', 'ENDPOINT_SLOW'], true],
    [['ONLINE', 'ONLINE', false, 1000], ['ENDPOINT_SLOW'], true],
    [['ONLINE', 'ONLINE', true, 2000], [], true],
    [['ONLINE', 'ONLINE', true, 999], [], false],
    [['ONLINE', 'ONLINE', true, null], [], false],
    [['PENDING', 'ONLINE', false, 5000], [], false]
]

for (const [input, events, isSlow] of cases) {
    test(`${input.join(', ')} gives ${events.join(' and ') || 'no event'}`, () => {
        assert.deepEqual(run(input), { events, isSlow })
    })
}

test('An event that is turned off is left out', () => {
    assert.deepEqual(run(['ONLINE', 'ONLINE', false, 5000], { notifySlow: false }), { events: [], isSlow: false })
    assert.deepEqual(run(['ONLINE', 'OFFLINE', false, 50], { notifyOffline: false }), { events: [], isSlow: false })
    assert.deepEqual(run(['OFFLINE', 'ONLINE', false, 50], { notifyRecovered: false }), { events: [], isSlow: false })
})

test('Without a usable webhook there are no events, but slowness is still tracked', () => {
    for (const overrides of [{ webhookEnabled: false }, { webhookUrl: null }]) {
        assert.deepEqual(run(['ONLINE', 'ONLINE', false, 5000], overrides), { events: [], isSlow: true })
        assert.deepEqual(run(['ONLINE', 'OFFLINE', false, 50], overrides), { events: [], isSlow: false })
    }
})
