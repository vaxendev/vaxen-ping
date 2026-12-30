import test from 'node:test'
import assert from 'node:assert/strict'
import { formatDuration } from '../shared/utils/duration.ts'

test('A duration names every unit that is not zero', () => {
    assert.equal(formatDuration(30), '30 s')
    assert.equal(formatDuration(60), '1 min')
    assert.equal(formatDuration(296), '4 min 56 s')
    assert.equal(formatDuration(3600), '1 h')
    assert.equal(formatDuration(86_400), '1 d')
    assert.equal(formatDuration(90_061), '1 d 1 h 1 min 1 s')
})

test('Parts of a second are kept', () => {
    assert.equal(formatDuration(7.5), '7.5 s')
})

test('Zero is zero seconds', () => {
    assert.equal(formatDuration(0), '0 s')
})

test('A long duration can be cut to its largest units', () => {
    assert.equal(formatDuration(90_061, 2), '1 d 1 h')
    assert.equal(formatDuration(3605, 2), '1 h')
})
