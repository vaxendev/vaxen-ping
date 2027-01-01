import test from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import {
    caddyBlock,
    copyMigrations,
    findLinks,
    findLongPaths,
    isPublicOrigin,
    isSupportedNode,
    isWantedPostgresFile,
    packageList,
    packageVersion,
    readOptions
} from '../deploy/windows/build.mjs'

const windows = join(import.meta.dirname, '../deploy/windows')

function createFolder(t, files = {}) {
    const folder = mkdtempSync(join(tmpdir(), 'vaxenping-build-'))

    t.after(() => rmSync(folder, { recursive: true, force: true }))

    for (const [name, content] of Object.entries(files)) {
        mkdirSync(dirname(join(folder, name)), { recursive: true })
        writeFileSync(join(folder, name), content)
    }

    return folder
}

test('Only an https origin without a path is taken', () => {
    assert.equal(isPublicOrigin('https://ping.example.com'), true)

    for (const value of [
        '',
        'ping.example.com',
        'http://ping.example.com',
        'https://ping.example.com/',
        'https://user@ping.example.com'
    ]) {
        assert.equal(isPublicOrigin(value), false, value)
    }
})

test('Only the versions of Node.js that Nuxt supports are taken', () => {
    for (const version of ['22.22.3', '24.15.0', '26.0.0', '26.14.0']) {
        assert.equal(isSupportedNode(version), true, version)
    }

    for (const version of ['22.22.2', '23.0.0', '24.14.9', '25.9.0']) {
        assert.equal(isSupportedNode(version), false, version)
    }
})

test('The options are the origin and two folders in any order', () => {
    const origin = 'https://ping.example.com'
    const expected = { publicOrigin: origin, postgres: 'C:\\pg', vcruntime: 'C:\\vc' }

    assert.deepEqual(readOptions([origin, '--postgres', 'C:\\pg', '--vcruntime', 'C:\\vc']), expected)
    assert.deepEqual(readOptions([origin, '--vcruntime', 'C:\\vc', '--postgres', 'C:\\pg']), expected)

    for (const args of [
        [],
        [origin],
        ['--postgres', 'C:\\pg', '--vcruntime', 'C:\\vc'],
        ['http://ping.example.com', '--postgres', 'C:\\pg', '--vcruntime', 'C:\\vc'],
        [origin, '--postgres', 'C:\\pg'],
        [origin, '--postgres', 'C:\\pg', '--vcruntime'],
        [origin, '--postgres', 'C:\\pg', '--other', 'C:\\vc'],
        [origin, '--postgres', 'C:\\pg', '--postgres', 'C:\\vc'],
        [origin, '--postgres', 'C:\\pg', '--vcruntime', 'C:\\vc', '--other', 'x']
    ]) {
        assert.equal(readOptions(args), null, args.join(' '))
    }
})

test('The version names the day, the commit and changes without a commit', () => {
    const date = new Date('2027-01-01T12:00:00Z')

    assert.equal(packageVersion(date, 'aabb065', false), '2027.01.01-aabb065')
    assert.equal(packageVersion(date, 'aabb065', true), '2027.01.01-aabb065-dirty')
})

test('A junction is found and a copy of the folder has none', (t) => {
    const folder = createFolder(t, { 'real/file.txt': 'x', 'modules/a/b.txt': 'x' })
    const copy = join(folder, 'copy')

    symlinkSync(join(folder, 'real'), join(folder, 'modules/a/link'), 'junction')

    assert.deepEqual(findLinks(join(folder, 'modules')), [join('a', 'link')])

    cpSync(join(folder, 'modules'), copy, { recursive: true, dereference: true })
    assert.deepEqual(findLinks(copy), [])
    assert.equal(readFileSync(join(copy, 'a/link/file.txt'), 'utf8'), 'x')
})

test('A path with more than 150 characters is found', (t) => {
    const allowed = join('a'.repeat(50), 'b'.repeat(99))
    const tooLong = join('a'.repeat(50), 'c'.repeat(100))
    const folder = createFolder(t, { [allowed]: 'x', [tooLong]: 'x' })

    assert.equal(allowed.length, 150)
    assert.deepEqual(findLongPaths(folder), [tooLong])
})

test('Only the needed files of PostgreSQL are taken', () => {
    for (const path of [
        'bin/postgres.exe',
        'bin/libpq.dll',
        'bin/icudt77.dll',
        'lib/plpgsql.dll',
        'share/postgres.bki',
        'share/timezone/UTC',
        'share/extension/plpgsql.control'
    ]) {
        assert.equal(isWantedPostgresFile(path), true, path)
    }

    for (const path of [
        'bin/pgbench.exe',
        'bin/wxbase3210u_vc_x64_custom.dll',
        'bin/testplug.dll',
        'bin/libecpg.dll',
        'lib/libpq.lib',
        'lib/libpgport.a',
        'lib/plperl.dll',
        'lib/jsonb_plpython3.dll',
        'lib/pltcl.dll',
        'share/extension/plperl.control',
        'share/locale/tr/x.mo',
        'share/doc/x',
        'share/man/x',
        'include/x.h',
        'symbols/postgres.pdb',
        'pgAdmin 4/bin/postgres.exe'
    ]) {
        assert.equal(isWantedPostgresFile(path), false, path)
    }
})

test('Migrations are copied with LF and without the lock file', (t) => {
    const from = createFolder(t, { '1_a/migration.sql': 'SELECT 1;\r\nSELECT 2;\r\n', 'migration_lock.toml': 'x' })
    const to = createFolder(t)

    copyMigrations(from, to)

    assert.deepEqual(readdirSync(to), ['1_a'])
    assert.equal(readFileSync(join(to, '1_a/migration.sql'), 'utf8'), 'SELECT 1;\nSELECT 2;\n')

    mkdirSync(join(from, '2_b'))
    assert.throws(() => copyMigrations(from, to), /2_b/)
})

test('The Caddy block gets the public host', () => {
    assert.equal(caddyBlock('PUBLIC_HOST {\n}\n', 'https://ping.example.com'), 'ping.example.com {\n}\n')
    assert.throws(() => caddyBlock('{\n}\n', 'https://ping.example.com'), /PUBLIC_HOST/)
    assert.throws(() => caddyBlock('PUBLIC_HOST PUBLIC_HOST', 'https://ping.example.com'), /PUBLIC_HOST/)
})

test('The list names the size and the path of each file', (t) => {
    const folder = createFolder(t, { 'Kur.cmd': 'abc', 'program/app/a b.txt': 'ğ' })

    assert.deepEqual(packageList(folder).split('\n').sort(), ['', '2 program\\app\\a b.txt', '3 Kur.cmd'])
})

test('Our own files are ASCII and have no comments', () => {
    const files = readdirSync(windows, { recursive: true }).filter(name => name.endsWith('.mjs'))

    assert.ok(files.length >= 9)

    for (const name of files) {
        const text = readFileSync(join(windows, name), 'utf8')

        assert.match(text, /^[\x20-\x7e\n\r]+$/, name)
        assert.doesNotMatch(text, /^\s*(\/\/|\/\*)/m, name)
    }
})
