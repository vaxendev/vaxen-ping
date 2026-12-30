import test from 'node:test'
import assert from 'node:assert/strict'
import { toCsvRow } from '../server/utils/csv.ts'

test('Cells are joined and empty ones stay empty', () => {
    assert.equal(toCsvRow(['a', null, 5]), 'a,,5\r\n')
})

test('Quotes, commas and line breaks are quoted', () => {
    assert.equal(toCsvRow(['say "hi", ok\nx']), '"say ""hi"", ok\nx"\r\n')
})

test('Cells that a spreadsheet could run as a formula start with an apostrophe', () => {
    for (const start of ['=', '+', '-', '@', '\t', '\r']) {
        assert.match(toCsvRow([`${start}1+1`]), /^"?'/, JSON.stringify(start))
    }

    assert.equal(toCsvRow(['=HYPERLINK("https://evil.example","x")']), '"\'=HYPERLINK(""https://evil.example"",""x"")"\r\n')
})
