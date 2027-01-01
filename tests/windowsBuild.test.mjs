import test from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import {
    caddyBlock,
    copyMigrations,
    findEnvFiles,
    findLicenses,
    findLinks,
    findLongPaths,
    findMissingPostgresParts,
    isPublicOrigin,
    isSupportedNode,
    isWantedPostgresFile,
    packageList,
    packageVersion,
    readOptions,
    removeSourceMaps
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

test('Only the versions of Node.js that have import.meta.main are taken', () => {
    for (const version of ['24.15.0', '26.0.0', '26.14.0']) {
        assert.equal(isSupportedNode(version), true, version)
    }

    for (const version of ['22.22.3', '23.0.0', '24.14.9', '25.9.0']) {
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

test('An incomplete folder of PostgreSQL is noticed', (t) => {
    const files = [
        ...['postgres', 'initdb', 'pg_ctl', 'pg_dump', 'pg_restore', 'psql'].map(name => `bin/${name}.exe`),
        'lib/dict_snowball.dll',
        'lib/plpgsql.dll',
        'share/extension/plpgsql--1.0.sql',
        'share/extension/plpgsql.control',
        'share/information_schema.sql',
        'share/pg_hba.conf.sample',
        'share/pg_ident.conf.sample',
        'share/postgres.bki',
        'share/postgresql.conf.sample',
        'share/snowball_create.sql',
        'share/sql_features.txt',
        'share/system_constraints.sql',
        'share/system_functions.sql',
        'share/system_views.sql',
        'share/timezone/UTC',
        'share/timezonesets/Default',
        'share/tsearch_data/english.stop'
    ]
    const folder = createFolder(t, Object.fromEntries(files.map(name => [name, 'x'])))

    assert.deepEqual(findMissingPostgresParts(folder), [])

    for (const name of files) {
        rmSync(join(folder, name))
        assert.deepEqual(findMissingPostgresParts(folder), [name])
        writeFileSync(join(folder, name), 'x')
    }

    rmSync(join(folder, 'share/postgres.bki'))
    rmSync(join(folder, 'share/timezonesets'), { recursive: true })
    assert.deepEqual(findMissingPostgresParts(folder), ['share/postgres.bki', 'share/timezonesets/Default'])
    assert.equal(findMissingPostgresParts(createFolder(t)).length, files.length)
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

test('A migration with its own transaction is refused', (t) => {
    const copyOne = (sql) => {
        const from = createFolder(t, { '1_a/migration.sql': sql })

        copyMigrations(from, createFolder(t))
    }

    for (const sql of [
        'BEGIN;\nSELECT 1;\nCOMMIT;',
        'SELECT 1; commit;',
        '-- x\nROLLBACK;',
        'SELECT 1; END;',
        'abort;',
        'SELECT 1;\r\nSTART  TRANSACTION;',
        'CREATE INDEX CONCURRENTLY "x" ON "User" ("id");'
    ]) {
        assert.throws(() => copyOne(sql), /1_a/, sql)
    }

    for (const sql of [
        '-- BEGIN; COMMIT;\nSELECT 1;',
        '/* ; COMMIT; */ SELECT \'; COMMIT; it\'\'s CONCURRENTLY\';',
        'DO $$ BEGIN PERFORM 1; COMMIT; END $$;',
        'DO $x$ BEGIN PERFORM 1; ROLLBACK; END $x$;',
        'ALTER TABLE "x" ADD COLUMN "; COMMIT" TEXT;'
    ]) {
        assert.doesNotThrow(() => copyOne(sql), sql)
    }
})

test('Source maps are removed together with the hint to them', (t) => {
    const folder = createFolder(t, {
        'index.mjs': 'run()\n//# sourceMappingURL=index.mjs.map\n',
        'index.mjs.map': '{}',
        'node_modules/a/b.js.map': '{}',
        'node_modules/a/b.js': 'x'
    })

    removeSourceMaps(folder)

    assert.equal(readFileSync(join(folder, 'index.mjs'), 'utf8').trimEnd(), 'run()')
    assert.equal(existsSync(join(folder, 'index.mjs.map')), false)
    assert.deepEqual(readdirSync(join(folder, 'node_modules/a')), ['b.js'])
})

test('The licenses are found and the one of PostgreSQL is required', (t) => {
    const license = 'PostgreSQL\nThe Regents of the\nUniversity of California'
    const folder = createFolder(t, { 'server_license.txt': license, 'COPYRIGHT': 'x', 'readme.txt': 'x' })
    const documents = createFolder(t, { 'doc/postgresql/html/legalnotice.html': license, 'doc/other.html': 'x' })

    assert.deepEqual(findLicenses(folder).sort(), ['COPYRIGHT', 'server_license.txt'])
    assert.deepEqual(findLicenses(documents), [join('doc', 'postgresql', 'html', 'legalnotice.html')])
    assert.throws(() => findLicenses(createFolder(t, { 'pgAdmin_license.txt': 'PostgreSQL' })), /license of PostgreSQL/)
})

test('Environment files are found', (t) => {
    const folder = createFolder(t, { 'a/.env': 'x', 'a/.env.local': 'x', 'a/env.txt': 'x' })

    assert.deepEqual(findEnvFiles(folder).sort(), [join('a', '.env'), join('a', '.env.local')])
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
