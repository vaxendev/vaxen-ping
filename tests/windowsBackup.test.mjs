import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import pg from 'pg'
import { outdatedBackups } from '../deploy/windows/program/tools/backup.mjs'
import { describeError, postgresEnvironment, readSettings, readTarget } from '../deploy/windows/program/tools/connection.mjs'

const nights = Array.from({ length: 9 }, (_, index) => `gece-2027-01-0${index + 1}_01-15-00.dump`)

test('Only the newest 7 backups of a kind are kept', () => {
    const leftover = 'gece-2027-01-01_01-15-00.dump.partial-1'
    const others = [
        'guncelleme-2025-01-01_00-00-00.dump',
        'guncelleme-2025-01-01_00-00-00.dump.partial-1',
        'my copy.dump',
        'gece-copy.dump'
    ]

    assert.deepEqual(
        outdatedBackups([...nights, ...others, leftover].reverse(), 'gece'),
        [nights[0], nights[1], leftover]
    )
    assert.deepEqual(outdatedBackups(nights.slice(0, 7), 'gece'), [])
})

test('The settings files win over the variables of the machine', (t) => {
    const folder = mkdtempSync(join(tmpdir(), 'vaxenping-settings-'))
    const files = [join(folder, 'a=b.env'), join(folder, 'admin.env')]

    t.after(() => rmSync(folder, { recursive: true }))
    writeFileSync(files[0], '\uFEFF# x\r\nDATABASE_URL=inner\r\nSMTP_URL=\r\n')
    writeFileSync(files[1], '# x\nDATABASE_ADMIN_URL=admin\n')

    const env = { DATABASE_URL: 'outer', SMTP_URL: 'outer', MAIL_FROM: 'outer', PGHOST: 'outer', pgOptions: 'outer' }

    assert.deepEqual(
        readSettings(['--no-warnings', ...files.map(file => `--env-file=${file}`)], env),
        { DATABASE_URL: 'inner', SMTP_URL: '', DATABASE_ADMIN_URL: 'admin' }
    )
    assert.deepEqual(env, { DATABASE_URL: 'outer', SMTP_URL: 'outer', MAIL_FROM: 'outer' })
})

test('Without a settings file the environment is used', () => {
    assert.deepEqual(readSettings([], { DATABASE_URL: 'outer', PGHOST: 'outer' }), { DATABASE_URL: 'outer' })
})

test('The parts of the database address are decoded', () => {
    assert.deepEqual(readTarget('postgresql://a%40b:c%2Fd%23@127.0.0.1:5440/my%20db'), {
        host: '127.0.0.1',
        port: '5440',
        user: 'a@b',
        password: 'c/d#',
        database: 'my db'
    })
    assert.equal(readTarget('postgresql://a@localhost/b').port, '5432')
})

test('A missing or wrong database address is named without its text', () => {
    for (const value of [undefined, '', 'secret', 'postgresql://a:%zz@localhost/b']) {
        assert.throws(() => readTarget(value), { message: 'The database address is missing or not valid' })
    }
})

test('The programs of PostgreSQL get only what they need', () => {
    assert.deepEqual(postgresEnvironment('postgresql://a:c%2Fd@127.0.0.1:5440/b', {
        SystemRoot: 'C:\\Windows',
        TEMP: 'C:\\Temp',
        PATH: 'C:\\Tools',
        PGHOST: 'outer',
        PGPASSWORD: 'outer',
        DATABASE_URL: 'outer',
        DATABASE_ADMIN_URL: 'outer'
    }), { SystemRoot: 'C:\\Windows', TEMP: 'C:\\Temp', PGPASSWORD: 'c/d' })
})

test('Only errors of the database are called that', () => {
    const databaseError = Object.assign(new pg.DatabaseError('secret', 0, 'error'), { code: '28P01' })

    assert.equal(describeError(databaseError), 'The database answered with an error (28P01)')
    assert.equal(describeError(Object.assign(new Error('secret'), { code: 'EPERM' })), 'The tool failed (EPERM)')
    assert.equal(describeError(Object.assign(new Error('secret'), { code: 'ENOENT' })), 'The tool failed (ENOENT)')
    assert.equal(describeError(new TypeError('secret')), 'The tool failed (TypeError)')
})
