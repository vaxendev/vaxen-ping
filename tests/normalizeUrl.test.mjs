import test from 'node:test'
import assert from 'node:assert/strict'
import { getUrlProblem, normalizeUrl } from '../app/utils/normalizeUrl.ts'

test('A URL without a protocol gets https', () => {
    assert.equal(normalizeUrl(' example.com '), 'https://example.com')
    assert.equal(normalizeUrl('localhost:3000'), 'https://localhost:3000')
})

test('A URL with a protocol keeps it', () => {
    assert.equal(normalizeUrl('http://a.b'), 'http://a.b')
    assert.equal(normalizeUrl('ftp://a.b'), 'ftp://a.b')
})

test('A URL that cannot be checked has a problem text', () => {
    assert.equal(getUrlProblem('ftp://a.b'), 'Only http and https URLs can be checked')
    assert.equal(getUrlProblem('https://not a host'), 'The URL is not valid')
    assert.equal(getUrlProblem('https://'), 'The URL is not valid')
})

test('An http or https URL has no problem text', () => {
    assert.equal(getUrlProblem('http://a.b'), undefined)
    assert.equal(getUrlProblem('https://a.b/path?x=1'), undefined)
})
