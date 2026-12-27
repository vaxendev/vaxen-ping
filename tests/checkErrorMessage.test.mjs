import test from 'node:test'
import assert from 'node:assert/strict'
import { getCheckErrorMessage } from '../server/utils/checkErrorMessage.ts'

test('A check without an error has no message', () => {
    assert.equal(getCheckErrorMessage(null), null)
})

test('Refused URLs explain what is not supported', () => {
    assert.equal(getCheckErrorMessage('URL port is not allowed'), 'Only ports 80 and 443 can be checked')
    assert.equal(getCheckErrorMessage('IP address is not allowed'), 'Local and private addresses cannot be checked')
    assert.equal(getCheckErrorMessage('URL credentials are not allowed'), 'URLs with a username or password cannot be checked')
})

test('Request failures get a short text', () => {
    assert.equal(getCheckErrorMessage('Request timeout'), 'The request timed out')
    assert.equal(getCheckErrorMessage('fetch failed'), 'Could not connect to the server')
    assert.equal(getCheckErrorMessage('HTTP 503'), 'The server answered with HTTP 503')
})

test('DNS errors do not reveal the raw text', () => {
    assert.equal(getCheckErrorMessage('getaddrinfo ENOTFOUND api.internal'), 'The hostname could not be resolved')
    assert.equal(getCheckErrorMessage('getaddrinfo EAI_AGAIN api.internal'), 'The hostname could not be resolved')
})

test('Unknown errors never reach the browser', () => {
    for (const raw of ['connect ECONNREFUSED 10.0.0.5:443', 'HTTP 500 at /srv/app.js', 'constructor', '']) {
        assert.equal(getCheckErrorMessage(raw), 'The check failed', raw)
    }
})
