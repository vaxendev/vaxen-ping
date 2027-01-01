import test from 'node:test'
import assert from 'node:assert/strict'
import dns from 'node:dns/promises'
import os from 'node:os'
import { Agent, MockAgent } from 'undici'
import { sendWebhook } from '../server/services/webhooks.ts'
import { checkEndpointV2 } from '../server/utils/checkEndpointV2.ts'
import { publicFetch } from '../server/utils/publicFetch.ts'
import { parseAllowedOwnHosts } from '../server/utils/targetAddress.ts'
import { validateTargetUrl } from '../server/utils/validateTargetUrl.ts'

const OWN = '93.184.215.14'
const OWN_IPV6 = '2606:4700:10::ac42:abcd'
const BLOCKED = '203.0.114.7'
const LISTED = 'vaxen.example, Desk.Vaxen.example'
const refused = { message: 'IP address is not allowed' }

function setEnv(t, values) {
    for (const [name, value] of Object.entries(values)) {
        const previous = process.env[name]

        if (value === undefined) delete process.env[name]
        else process.env[name] = value

        t.after(() => {
            if (previous === undefined) delete process.env[name]
            else process.env[name] = previous
        })
    }
}

let now = 10_000_000

function setUp(t, allowed) {
    setEnv(t, { ALLOWED_OWN_HOSTS: allowed, BLOCKED_TARGET_IPS: BLOCKED })
    now += 10_000
    t.mock.method(os, 'networkInterfaces', () => ({
        eth0: [{ address: OWN }, { address: OWN_IPV6 }, { address: '10.0.0.5' }, { address: '100.101.102.103' }]
    }))
    t.mock.method(performance, 'now', () => now)
}

const validate = (url, addresses, allowOwnHosts = true) => validateTargetUrl(
    url,
    AbortSignal.timeout(1000),
    async () => addresses.map(address => ({ address, family: address.includes(':') ? 6 : 4 })),
    undefined,
    allowOwnHosts
)

function answerRequests(t, host, address) {
    const mockAgent = new MockAgent()

    mockAgent.disableNetConnect()
    const pool = mockAgent.get(`https://${host}`)

    for (const method of ['GET', 'POST']) pool.intercept({ path: '/', method }).reply(200, 'ok').persist()

    t.mock.method(dns.Resolver.prototype, 'resolve4', async () => [address])
    t.mock.method(dns.Resolver.prototype, 'resolve6', async () => [])

    return t.mock.method(Agent.prototype, 'dispatch', (options, handler) => pool.dispatch(options, handler))
}

const check = url => checkEndpointV2({ url, method: 'GET', timeout: 1000, expectedStatus: '2xx' })

test('A listed host may use the own and the listed public addresses', async (t) => {
    setUp(t, LISTED)

    for (const address of [OWN, OWN_IPV6, BLOCKED, '8.8.8.8']) {
        assert.equal((await validate('https://vaxen.example/', [address])).addresses[0].address, address)
    }
    assert.ok(await validate('https://VAXEN.example/', [OWN]))
    assert.ok(await validate('https://desk.vaxen.example/', [OWN, BLOCKED]))
})

test('Only the exact host name is listed', async (t) => {
    setUp(t, LISTED)

    for (const host of ['other.example', 'www.vaxen.example', 'notvaxen.example', 'vaxen.example.com', 'vaxen.example.']) {
        await assert.rejects(validate(`https://${host}/`, [OWN]), refused, host)
        await assert.rejects(validate(`https://${host}/`, [BLOCKED]), refused, host)
    }
})

test('A listed host is refused at every address that is not public', async (t) => {
    setUp(t, LISTED)

    for (const address of [
        '127.0.0.1', '0.0.0.0', '10.0.0.5', '172.16.0.1', '192.168.1.10', '100.101.102.103', '169.254.169.254',
        '100.100.100.200', '168.63.129.16', '::1', '::', 'fd00:ec2::254', 'fe80::1', '64:ff9b::5db8:d70e',
        '::5db8:d70e', '::10.0.0.5', '::ffff:127.0.0.1', '::ffff:168.63.129.16'
    ]) {
        await assert.rejects(validate('https://vaxen.example/', [address]), refused, address)
        await assert.rejects(validate('https://vaxen.example/', [OWN, address]), refused, address)
    }
})

test('The other URL rules stay for a listed host', async (t) => {
    setUp(t, LISTED)

    await assert.rejects(validate('https://vaxen.example:8443/', [OWN]), { message: 'URL port is not allowed' })
    await assert.rejects(validate('ftp://vaxen.example/', [OWN]), { message: 'Invalid URL protocol' })
    await assert.rejects(validate('https://a:b@vaxen.example/', [OWN]), { message: 'URL credentials are not allowed' })
    await assert.rejects(validate(`https://${OWN}/`, [OWN]), refused)
    await assert.rejects(validate('https://localhost/', [OWN]), refused)
})

test('Without the option a listed host is refused', async (t) => {
    setUp(t, LISTED)

    await assert.rejects(validateTargetUrl(
        'https://vaxen.example/',
        AbortSignal.timeout(1000),
        async () => [{ address: OWN, family: 4 }]
    ), refused)
    await assert.rejects(validate('https://vaxen.example/', [OWN], false), refused)
    await assert.rejects(validate('https://vaxen.example/', [BLOCKED], false), refused)
})

test('An empty list changes nothing', async (t) => {
    for (const value of [undefined, '', '  ']) {
        setUp(t, value)
        await assert.rejects(validate('https://vaxen.example/', [OWN]), refused)
        await assert.rejects(validate('https://vaxen.example/', [BLOCKED]), refused)
        t.mock.restoreAll()
    }
})

test('A check reaches a listed host on the own address and nothing else there', async (t) => {
    setUp(t, LISTED)
    const dispatch = answerRequests(t, 'vaxen.example', OWN)

    assert.equal((await check('https://vaxen.example/')).status, 'ONLINE')
    assert.equal(dispatch.mock.callCount(), 1)

    const other = await check('https://other.example/')

    assert.equal(other.status, 'OFFLINE')
    assert.equal(other.errorMessage, refused.message)
    assert.equal(dispatch.mock.callCount(), 1)
})

test('A webhook and a plain request do not reach a listed host on the own address', async (t) => {
    setUp(t, LISTED)
    const dispatch = answerRequests(t, 'vaxen.example', OWN)

    assert.deepEqual(await sendWebhook('https://vaxen.example/', 'TEST', null), {
        outcome: 'failed',
        statusCode: null,
        error: 'Local and private addresses cannot be used'
    })
    await assert.rejects(publicFetch('https://vaxen.example/', { method: 'GET', timeoutMs: 1000 }), refused)
    assert.equal(dispatch.mock.callCount(), 0)
})

test('The list is read in lower case without spaces', () => {
    assert.deepEqual(parseAllowedOwnHosts(' Vaxen.space ,desk.vaxen.space,xn--rnek-4qa.com'), [
        'vaxen.space', 'desk.vaxen.space', 'xn--rnek-4qa.com'
    ])
    for (const value of [undefined, '', '  ']) assert.deepEqual(parseAllowedOwnHosts(value), [])
})

test('An invalid host name is refused by name', () => {
    for (const entry of [
        '', '93.184.215.14', '1.2', '0x5d.0xb8', '2606:4700:10::1', '[2606:4700:10::1]', '*.vaxen.space', '*',
        'https://vaxen.space', 'vaxen.space:443', 'vaxen.space/', 'vaxen.space/status', 'a@vaxen.space',
        'localhost', 'vaxen', 'vaxen.space.', '.vaxen.space', 'vaxen..space', '-a.vaxen.space', 'a-.vaxen.space',
        'vaxen.space desk.vaxen.space', 'örnek.com', `${'a'.repeat(64)}.com`
    ]) {
        assert.throws(() => parseAllowedOwnHosts(`example.com, ${entry}`), {
            message: `ALLOWED_OWN_HOSTS has an invalid host name: "${entry}"`
        })
    }

    assert.throws(() => parseAllowedOwnHosts('a.example,,b.example'), /ALLOWED_OWN_HOSTS has an invalid host name: ""/)
})
