import test from 'node:test'
import assert from 'node:assert/strict'
import { getChangedUrlProblem, getTargetUrlProblem, validateTargetUrl } from '../server/utils/validateTargetUrl.ts'

const signal = AbortSignal.timeout(10_000)
const problem = (url) => getTargetUrlProblem(new URL(url))

test('Ports other than 80 and 443 are a problem', () => {
    assert.equal(problem('https://example.com:8443/health'), 'URL port is not allowed')
    assert.equal(problem('http://example.com:3000'), 'URL port is not allowed')
})

test('Localhost names are a problem', () => {
    for (const host of ['localhost', 'LOCALHOST', 'localhost.', 'api.localhost']) {
        assert.equal(problem(`http://${host}/`), 'IP address is not allowed', host)
    }
})

test('Literal non-public addresses are a problem in every notation', () => {
    for (const host of [
        '127.0.0.1', '127.1', '2130706433', '0x7f000001', '0.0.0.0',
        '10.0.0.1', '172.16.0.1', '192.168.1.10', '169.254.169.254',
        '[::1]', '[fe80::1]', '[fd00::1]', '[::ffff:127.0.0.1]'
    ]) {
        assert.equal(problem(`http://${host}/`), 'IP address is not allowed', host)
    }
})

test('Other protocols and credentials are a problem', () => {
    assert.equal(problem('ftp://example.com'), 'Invalid URL protocol')
    assert.equal(problem('https://user:pass@example.com'), 'URL credentials are not allowed')
})

test('Public addresses and names are accepted without a DNS lookup', () => {
    for (const url of [
        'https://example.com/health', 'http://example.com:80', 'https://example.com:443',
        'http://example.com:443', 'https://does-not-resolve.invalid', 'https://localhost.example.com',
        'https://8.8.8.8', 'https://[2606:4700:4700::1111]'
    ]) {
        assert.equal(problem(url), null, url)
    }
})

test('validateTargetUrl still refuses the same URLs at check time', async () => {
    await assert.rejects(validateTargetUrl('http://example.com:3000', signal), { message: 'URL port is not allowed' })
    await assert.rejects(validateTargetUrl('http://localhost', signal), { message: 'IP address is not allowed' })
    await assert.rejects(validateTargetUrl('http://[::1]', signal), { message: 'IP address is not allowed' })
    await assert.rejects(validateTargetUrl('ftp://example.com', signal), { message: 'Invalid URL protocol' })
    await assert.rejects(validateTargetUrl('https://user@example.com', signal), { message: 'URL credentials are not allowed' })
})

test('validateTargetUrl returns the resolved addresses of a public target', async () => {
    const { target, addresses } = await validateTargetUrl('https://8.8.8.8/dns', signal)

    assert.equal(target.href, 'https://8.8.8.8/dns')
    assert.deepEqual(addresses, [{ address: '8.8.8.8', family: 4 }])
})

test('A stored URL is not checked again when it is saved unchanged', () => {
    const stored = 'https://example.com:8443/health'

    assert.equal(getChangedUrlProblem(stored, stored), null)
    assert.equal(getChangedUrlProblem('https://example.com/health', stored), null)
    assert.equal(getChangedUrlProblem('https://example.com:9000/health', stored), 'URL port is not allowed')
})

test('A URL without a stored one is always checked', () => {
    assert.equal(getChangedUrlProblem('https://example.com:8443/health', undefined), 'URL port is not allowed')
    assert.equal(getChangedUrlProblem('https://example.com/health', undefined), null)
})
