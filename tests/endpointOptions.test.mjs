import test from 'node:test'
import assert from 'node:assert/strict'
import {
    createEndpointForm,
    expectedStatusOptions,
    formatInterval,
    formatTimeout,
    intervalOptions,
    timeoutOptions,
    withCurrentOption
} from '../app/utils/endpointOptions.ts'

test('The option lists have the expected values and labels', () => {
    assert.deepEqual(intervalOptions, [
        { label: '30 seconds', value: 30 },
        { label: '1 minute', value: 60 },
        { label: '5 minutes', value: 300 },
        { label: '30 minutes', value: 1800 }
    ])
    assert.deepEqual(timeoutOptions, [
        { label: '5 seconds', value: 5000 },
        { label: '10 seconds', value: 10000 },
        { label: '15 seconds', value: 15000 },
        { label: '30 seconds', value: 30000 }
    ])
    assert.deepEqual(
        expectedStatusOptions.map(option => option.value),
        ['2xx-3xx', '2xx', '200', '201', '204', '301', '302', '401', '403']
    )
    assert.deepEqual(expectedStatusOptions.slice(0, 2).map(option => option.label), ['2xx or 3xx', '2xx only'])
})

test('An interval outside the list is added in order', () => {
    const options = withCurrentOption(intervalOptions, 45, formatInterval)

    assert.deepEqual(options.map(option => option.value), [30, 45, 60, 300, 1800])
    assert.deepEqual(options[1], { label: '45 seconds', value: 45 })
    assert.equal(intervalOptions.length, 4)
})

test('A value from the list changes nothing', () => {
    assert.deepEqual(withCurrentOption(intervalOptions, 60, formatInterval), intervalOptions)
})

test('A status code outside the list is added at the end', () => {
    assert.deepEqual(
        withCurrentOption(expectedStatusOptions, '418', String).at(-1),
        { label: '418', value: '418' }
    )
})

test('Durations use the largest unit that fits evenly', () => {
    assert.equal(formatInterval(90), '90 seconds')
    assert.equal(formatInterval(3600), '1 hour')
    assert.equal(formatInterval(86400), '24 hours')
    assert.equal(formatTimeout(1000), '1 second')
    assert.equal(formatTimeout(7500), '7.5 seconds')
})

test('A new form starts empty with the defaults', () => {
    assert.deepEqual(createEndpointForm(), {
        name: '',
        url: '',
        method: 'GET',
        interval: 60,
        timeout: 5000,
        expectedStatus: '2xx-3xx',
        enabled: true
    })

    const form = createEndpointForm({ interval: 300, timeout: 10000, enabled: false })
    assert.deepEqual([form.interval, form.timeout, form.enabled], [300, 10000, false])
})
