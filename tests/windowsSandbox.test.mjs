import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { preparePackages, readResult, sandboxConfiguration } from '../deploy/windows/sandbox/run.mjs'

function makeFolder(t) {
    const folder = mkdtempSync(join(tmpdir(), 'vaxenping sandbox & (1)-'))
    t.after(() => rmSync(folder, { recursive: true, force: true }))
    return folder
}

const packageList = folder => `${readdirSync(folder, { recursive: true }).join('\n')}\n`

test('the three packages differ only in what the scenario needs', (t) => {
    const folder = makeFolder(t)
    const source = join(folder, 'package')
    const files = {
        'Kur.cmd': 'x',
        'program/settings.json': '{"version":"1.0","port":4100}',
        'program/dosyalar.txt': 'old',
        'program/app/server/index.mjs': 'good',
        'program/migrations/20260101000000_init/migration.sql': 'SELECT 1;'
    }

    for (const [name, text] of Object.entries(files)) {
        mkdirSync(dirname(join(source, name)), { recursive: true })
        writeFileSync(join(source, name), text)
    }

    const target = join(folder, 'sandbox')
    mkdirSync(join(target, 'paket1/left-over'), { recursive: true })
    preparePackages(source, target, packageList)

    const read = (number, name) => readFileSync(join(target, `paket${number}`, name), 'utf8')
    const settings = [1, 2, 3].map(number => JSON.parse(read(number, 'program/settings.json')))
    const migrations = [1, 2, 3].map(number => readdirSync(join(target, `paket${number}/program/migrations`)))

    assert.deepEqual(settings.map(({ version }) => version), ['1.0', '1.0-paket2', '1.0-paket3'])
    assert.ok(settings.every(({ port }) => port === 4100))
    assert.deepEqual(migrations.map(names => names.length), [1, 2, 3])
    assert.deepEqual(migrations[2].slice(0, 2), migrations[1])
    assert.match(read(2, `program/migrations/${migrations[1][1]}/migration.sql`), /CREATE TABLE "SandboxProbe"/)
    assert.match(read(3, `program/migrations/${migrations[2][2]}/migration.sql`), /DELETE FROM "User"/)
    assert.equal(read(2, 'program/app/server/index.mjs'), 'good')
    assert.match(read(3, 'program/app/server/index.mjs'), /process\.exit\(1\)/)

    for (const number of [1, 2, 3]) {
        const list = read(number, 'program/dosyalar.txt')
        assert.doesNotMatch(list, /old|dosyalar|left-over/)
        assert.match(list, /settings\.json/)
    }
})

test('the sandbox has no network and can write only the results', () => {
    const text = sandboxConfiguration('C:\\a & b\\sandbox', 'C:\\a & b\\sonuc')

    assert.match(text, /<Networking>Disable<\/Networking>/)
    assert.match(text, /<HostFolder>C:\\a &amp; b\\sandbox<\/HostFolder>\s*<SandboxFolder>[^<]+<\/SandboxFolder>\s*<ReadOnly>true<\/ReadOnly>/)
    assert.match(text, /<HostFolder>C:\\a &amp; b\\sonuc<\/HostFolder>\s*<SandboxFolder>[^<]+<\/SandboxFolder>\s*<ReadOnly>false<\/ReadOnly>/)
    assert.match(text, /<Command>powershell\.exe .*scenario\.ps1.*<\/Command>/)
})

test('the result counts only when it is complete', (t) => {
    const file = join(makeFolder(t), 'sonuc.json')

    assert.equal(readResult(file), null)
    writeFileSync(file, '{"finished":tr')
    assert.equal(readResult(file), null)
    writeFileSync(file, '{"finished":false,"ok":false,"steps":[]}')
    assert.equal(readResult(file), null)
    writeFileSync(file, '\uFEFF{"finished":true,"ok":true,"steps":[]}')
    assert.deepEqual(readResult(file), { finished: true, ok: true, steps: [] })
})
