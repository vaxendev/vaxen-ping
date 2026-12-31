import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import { sendWebhook } from '../server/services/webhooks.ts'
import { publicFetch } from '../server/utils/publicFetch.ts'
import { getOwnAddresses, isAllowedAddress, parseBlockedTargets } from '../server/utils/targetAddress.ts'
import { getChangedUrlProblem, getTargetUrlProblem, validateTargetUrl } from '../server/utils/validateTargetUrl.ts'

const own = ['127.0.0.1', '93.184.215.14', 'fe80::1%eth0', '2606:4700:10::ac42:abcd']
const isAllowed = address => isAllowedAddress(address, own, '')
const refused = { message: 'IP address is not allowed' }

function blockTargets(t, value) {
    const previous = process.env.BLOCKED_TARGET_IPS

    process.env.BLOCKED_TARGET_IPS = value
    t.after(() => {
        if (previous === undefined) delete process.env.BLOCKED_TARGET_IPS
        else process.env.BLOCKED_TARGET_IPS = previous
    })
}

test('Own addresses are refused in every spelling', () => {
    for (const address of [
        '93.184.215.14', '::ffff:93.184.215.14', '::ffff:5db8:d70e', '0:0:0:0:0:ffff:5db8:d70e',
        '::93.184.215.14',
        '2606:4700:10::ac42:abcd', '2606:4700:0010:0000:0000:0000:ac42:abcd', '2606:4700:10::AC42:ABCD',
        '2606:4700:10::ac42:abcd%eth0', '2606:4700:10::172.66.171.205'
    ]) {
        assert.equal(isAllowed(address), false, address)
    }
})

test('Own addresses are matched when the interface reports another spelling', () => {
    assert.equal(isAllowedAddress('93.184.215.14', ['::ffff:93.184.215.14'], ''), false)
    assert.equal(isAllowedAddress('2606:4700:10::1', ['2606:4700:10:0:0:0:0:1%3'], ''), false)
})

test('Ordinary public addresses are allowed', () => {
    for (const address of ['8.8.8.8', '93.184.215.15', '::ffff:8.8.8.8', '2606:4700:10::ac42:abce']) {
        assert.equal(isAllowed(address), true, address)
    }
})

test('Platform and metadata addresses are refused', () => {
    for (const address of [
        '168.63.129.16', '::ffff:168.63.129.16', '169.254.169.254', '100.100.100.200', 'fd00:ec2::254'
    ]) {
        assert.equal(isAllowedAddress(address, [], ''), false, address)
    }
})

test('Listed addresses and ranges are refused, their neighbours are not', () => {
    const list = ' 203.0.114.7 , 198.51.101.0/24,2a01:4f8:1:2::/64, ::ffff:5.6.7.0/120 '
    const allows = address => isAllowedAddress(address, [], list)

    for (const address of [
        '203.0.114.7', '::ffff:203.0.114.7', '198.51.101.0', '198.51.101.255', '2a01:4f8:1:2:ffff::1', '5.6.7.8'
    ]) {
        assert.equal(allows(address), false, address)
    }

    for (const address of ['203.0.114.8', '198.51.102.0', '2a01:4f8:1:3::1', '5.6.8.1']) {
        assert.equal(allows(address), true, address)
    }
})

test('An unset or blank list blocks nothing', () => {
    for (const value of [undefined, '', '  ']) {
        assert.deepEqual(parseBlockedTargets(value), [])
    }
})

test('An invalid entry is refused by name', () => {
    for (const entry of [
        'example.com', '1.2.3', '1.2.3.4/33', '1.2.3.4/', '1.2.3.4/-1', '1.2/8', '1.2.3.4/8/8', '2a01::/129',
        '::ffff:1.2.3.4/64', '1.2.3.4 5.6.7.8',
        'fe80::1%eth0', 'fe80::1%eth0.100', 'fe80::1%br-abc', 'fe80::1%eth0/64', 'fe80::1%br-abc/64'
    ]) {
        assert.throws(() => parseBlockedTargets(`8.8.8.8, ${entry}`), {
            message: `BLOCKED_TARGET_IPS has an invalid address or range: "${entry}"`
        })
    }

    assert.throws(() => parseBlockedTargets('8.8.8.8,,1.1.1.1'), /BLOCKED_TARGET_IPS has an invalid address or range: ""/)
})

test('Interfaces are read again after a few seconds', (t) => {
    let now = 1_000_000
    let address = '93.184.215.14'

    t.mock.method(performance, 'now', () => now)
    const read = t.mock.method(os, 'networkInterfaces', () => ({ eth0: [{ address }], down: undefined }))

    assert.deepEqual(getOwnAddresses(), ['93.184.215.14'])
    address = '93.184.215.20'
    assert.deepEqual(getOwnAddresses(), ['93.184.215.14'])
    assert.equal(read.mock.callCount(), 1)

    now += 5000
    assert.deepEqual(getOwnAddresses(), ['93.184.215.20'])
    assert.equal(isAllowedAddress('93.184.215.20'), false)
})

test('A failing interface read has a clear message and refuses every request', async (t) => {
    const cause = new Error('uv_interface_addresses returned Unknown system error 13')
    const failure = { message: 'Could not read the network interfaces of this machine', cause }
    let now = 2_000_000
    let fails = true

    t.mock.method(performance, 'now', () => now)
    t.mock.method(os, 'networkInterfaces', () => {
        if (fails) throw cause

        return { eth0: [{ address: '93.184.215.14' }] }
    })

    assert.throws(() => getOwnAddresses(), failure)

    fails = false
    assert.deepEqual(getOwnAddresses(), ['93.184.215.14'])

    fails = true
    now += 5000
    assert.throws(() => isAllowedAddress('8.8.8.8'), failure)
    await assert.rejects(validateTargetUrl(
        'https://monitor.example.com/',
        AbortSignal.timeout(1000),
        async () => [{ address: '8.8.8.8', family: 4 }]
    ), failure)
})

test('Own addresses in a URL are a problem in every notation', () => {
    for (const host of [
        '93.184.215.14', '0x5db8d70e', '1572394766', '[::ffff:93.184.215.14]', '[2606:4700:0010:0:0:0:ac42:abcd]'
    ]) {
        assert.equal(getTargetUrlProblem(new URL(`https://${host}/`), isAllowed), refused.message, host)
    }
})

test('Every DNS answer is compared with the own addresses', async () => {
    const validate = addresses => validateTargetUrl(
        'https://monitor.example.com/',
        AbortSignal.timeout(1000),
        async () => addresses.map(address => ({ address, family: address.includes(':') ? 6 : 4 })),
        isAllowed
    )

    await assert.rejects(validate(['93.184.215.14']), refused)
    await assert.rejects(validate(['2606:4700:10:0::ac42:abcd']), refused)
    await assert.rejects(validate(['8.8.8.8', '93.184.215.14']), refused)
    await assert.rejects(validate(['8.8.8.8', '2606:4700:10::ac42:abcd']), refused)
    assert.equal((await validate(['8.8.8.8'])).addresses[0].address, '8.8.8.8')
})

test('DNS answers are compared with the interfaces and the list by default', async (t) => {
    blockTargets(t, '203.0.114.0/24')
    t.mock.method(performance, 'now', () => 3_000_000)
    t.mock.method(os, 'networkInterfaces', () => ({ eth0: [{ address: '93.184.215.14' }] }))

    const validate = address => validateTargetUrl(
        'https://monitor.example.com/',
        AbortSignal.timeout(1000),
        async () => [{ address, family: 4 }]
    )

    await assert.rejects(validate('93.184.215.14'), refused)
    await assert.rejects(validate('203.0.114.7'), refused)
    assert.equal((await validate('8.8.8.8')).addresses[0].address, '8.8.8.8')
})

test('Saving, checking and webhooks all refuse a listed address', async (t) => {
    blockTargets(t, '203.0.114.0/24')

    const url = 'https://203.0.114.7/'

    assert.equal(getChangedUrlProblem(url, undefined), refused.message)
    assert.equal(getChangedUrlProblem(url, 'https://example.com/'), refused.message)
    await assert.rejects(publicFetch(url, { method: 'GET', timeoutMs: 1000 }), refused)
    assert.deepEqual(await sendWebhook(url, 'TEST', null), {
        outcome: 'failed',
        statusCode: null,
        error: 'Local and private addresses cannot be used'
    })
})
