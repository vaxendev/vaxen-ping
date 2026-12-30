import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeUrl } from '../app/utils/normalizeUrl.ts'

test('A URL without a protocol gets https', () => {
    assert.equal(normalizeUrl(' example.com '), 'https://example.com')
    assert.equal(normalizeUrl('localhost:3000'), 'https://localhost:3000')
})

test('A URL with a protocol keeps it', () => {
    assert.equal(normalizeUrl('http://a.b'), 'http://a.b')
    assert.equal(normalizeUrl('ftp://a.b'), 'ftp://a.b')
})
