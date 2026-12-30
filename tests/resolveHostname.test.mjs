import test from 'node:test'
import assert from 'node:assert/strict'
import dns from 'node:dns/promises'
import { resolveHostname } from '../server/utils/resolveHostname.ts'
import { getCheckErrorMessage } from '../server/utils/checkErrorMessage.ts'
import { validateTargetUrl } from '../server/utils/validateTargetUrl.ts'
import { startDnsServer } from './helpers/dnsServer.mjs'

const signal = () => AbortSignal.timeout(10_000)

const records = {
    'silent-six.test': { A: ['93.184.215.14'], AAAA: null },
    'silent-four.test': { A: null, AAAA: ['2606:4700::1111'] },
    'silent-both.test': { A: null, AAAA: null },
    'late-private.test': { A: ['93.184.215.14'], AAAA: ['fd00::1'], delayMs: { AAAA: 200 } },
    'both.test': { A: ['93.184.215.14'], AAAA: ['2606:4700::1111'] },
    'six.test': { AAAA: ['2606:4700::1111'] },
    'empty.test': {},
    'private.test': { A: ['10.0.0.1'] },
    'mixed.test': { A: ['93.184.215.14', '192.168.1.10'] },
    'mixed-family.test': { A: ['93.184.215.14'], AAAA: ['fd00::1'] },
    'mapped.test': { AAAA: ['::ffff:127.0.0.1'] },
    'public-and-mapped.test': { A: ['93.184.215.14'], AAAA: ['::ffff:169.254.169.254'] }
}

test('IPv4 addresses come before IPv6 addresses', async (t) => {
    const { address } = await startDnsServer(t, records)

    assert.deepEqual(await resolveHostname('both.test', signal(), [address]), [
        { address: '93.184.215.14', family: 4 },
        { address: '2606:4700::1111', family: 6 }
    ])
})

test('A name with only IPv6 addresses is resolved', async (t) => {
    const { address } = await startDnsServer(t, records)

    assert.deepEqual(await resolveHostname('six.test', signal(), [address]), [
        { address: '2606:4700::1111', family: 6 }
    ])
})

test('A literal address needs no query', async (t) => {
    const server = await startDnsServer(t, records)

    assert.deepEqual(await resolveHostname('8.8.8.8', signal(), [server.address]), [{ address: '8.8.8.8', family: 4 }])
    assert.deepEqual(await resolveHostname('2606:4700::1111', signal(), [server.address]), [
        { address: '2606:4700::1111', family: 6 }
    ])
    assert.equal(server.queries, 0)
})

test('An unknown name and a name without addresses get the friendly text', async (t) => {
    const { address } = await startDnsServer(t, records)

    for (const name of ['unknown.test', 'empty.test']) {
        await assert.rejects(resolveHostname(name, signal(), [address]), (error) => {
            assert.equal(getCheckErrorMessage(error.message), 'The hostname could not be resolved')
            return true
        })
    }
})

test('A silent nameserver is given up when the signal aborts', async (t) => {
    const { address } = await startDnsServer(t)
    const start = performance.now()

    await assert.rejects(
        resolveHostname('both.test', AbortSignal.timeout(200), [address]),
        { name: 'TimeoutError' }
    )
    assert.ok(performance.now() - start < 1000)
})

test('Many lookups at a silent nameserver do not delay another one', async (t) => {
    const silent = await startDnsServer(t)
    const { address } = await startDnsServer(t, records)
    const stuck = Array.from({ length: 20 }, () =>
        assert.rejects(resolveHostname('both.test', AbortSignal.timeout(1500), [silent.address])))
    const start = performance.now()

    await resolveHostname('both.test', signal(), [address])
    assert.ok(performance.now() - start < 500)
    await Promise.all(stuck)
})

test('The system lookup is used only when no nameserver can be reached', async (t) => {
    const lookup = t.mock.method(dns, 'lookup', async () => [
        { address: '2606:4700::1111', family: 6 },
        { address: '93.184.215.14', family: 4 }
    ])
    const { address } = await startDnsServer(t, records)

    await assert.rejects(resolveHostname('unknown.test', signal(), [address]))
    assert.equal(lookup.mock.callCount(), 0)

    const closed = await startDnsServer(null, records)

    closed.close()

    for (const servers of [[closed.address], []]) {
        lookup.mock.resetCalls()
        assert.deepEqual(await resolveHostname('both.test', signal(), servers), [
            { address: '93.184.215.14', family: 4 },
            { address: '2606:4700::1111', family: 6 }
        ])
        assert.equal(lookup.mock.callCount(), 1)
    }
})

test('One silent address family does not use up the time of the check', async (t) => {
    const { address } = await startDnsServer(t, records)

    for (const [name, expected] of [
        ['silent-six.test', { address: '93.184.215.14', family: 4 }],
        ['silent-four.test', { address: '2606:4700::1111', family: 6 }]
    ]) {
        const start = performance.now()

        assert.deepEqual(await resolveHostname(name, AbortSignal.timeout(3000), [address]), [expected])
        assert.ok(performance.now() - start < 1000, name)
    }
})

test('A name without an answer for either family still times out', async (t) => {
    const { address } = await startDnsServer(t, records)

    await assert.rejects(resolveHostname('silent-both.test', AbortSignal.timeout(1500), [address]), {
        name: 'TimeoutError'
    })
})

test('Every resolved address has to be public', async (t) => {
    const { address } = await startDnsServer(t, records)
    const validate = name => validateTargetUrl(`https://${name}/`, signal(), (hostname, signal) =>
        resolveHostname(hostname, signal, [address]))

    for (const name of [
        'private.test', 'mixed.test', 'mixed-family.test', 'mapped.test', 'public-and-mapped.test',
        'late-private.test'
    ]) {
        await assert.rejects(validate(name), { message: 'IP address is not allowed' }, name)
    }

    const { addresses } = await validate('both.test')

    assert.equal(addresses[0].address, '93.184.215.14')
})
