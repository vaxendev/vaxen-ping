import test from 'node:test'
import assert from 'node:assert/strict'
import { createAuthToken, getTokenExpiry, hashAuthToken } from '../server/utils/authTokens.ts'

test('A token is 32 random bytes and is stored as its hash', () => {
    const first = createAuthToken()
    const second = createAuthToken()

    assert.match(first.token, /^[0-9a-f]{64}$/)
    assert.equal(hashAuthToken(first.token), first.tokenHash)
    assert.notEqual(first.tokenHash, first.token)
    assert.notEqual(first.token, second.token)
})

test('The hash is SHA-256', () => {
    assert.equal(hashAuthToken('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
})

test('A reset link works for 30 minutes and a verification link for 24 hours', () => {
    const now = new Date('2026-12-30T10:00:00.000Z')

    assert.equal(getTokenExpiry('PASSWORD_RESET', now).toISOString(), '2026-12-30T10:30:00.000Z')
    assert.equal(getTokenExpiry('EMAIL_VERIFICATION', now).toISOString(), '2026-12-31T10:00:00.000Z')
})
