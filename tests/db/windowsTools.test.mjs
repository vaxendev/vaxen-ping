import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, truncateSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { text } from 'node:stream/consumers'
import pg from 'pg'
import { copyMigrations } from '../../deploy/windows/build.mjs'
import { backUp } from '../../deploy/windows/program/tools/backup.mjs'
import { countPending, migrate } from '../../deploy/windows/program/tools/migrate.mjs'
import { restore } from '../../deploy/windows/program/tools/restore.mjs'
import { setUp } from '../../deploy/windows/program/tools/setup.mjs'
import { addUser, connect, getTestUrl, runPrisma } from './helpers.mjs'

const repo = join(import.meta.dirname, '../..')
const tools = join(repo, 'deploy/windows/program/tools')
const binDir = process.env.TEST_POSTGRES_BIN ?? 'C:/Program Files/PostgreSQL/18/bin'
const withPrograms = {
    skip: existsSync(join(binDir, 'pg_dump.exe')) ? false : `pg_dump.exe is missing in ${binDir}`
}

const adminUrl = getTestUrl()
const base = decodeURIComponent(new URL(adminUrl).pathname.slice(1)).replace(/_test$/, '')
const name = `${base}_windows_test`
const role = `${base}_windows`
const admin = connect(adminUrl)

function urlWith(password) {
    const url = new URL(adminUrl)

    url.username = role
    url.password = encodeURIComponent(password)
    url.pathname = `/${name}`

    return url.href
}

const databaseUrl = urlWith('first:/@#%')

async function clean() {
    for (const database of [name, `${name}_geri`, `${name}_eski`]) {
        await admin.pool.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`)
    }

    await admin.pool.query(`DROP ROLE IF EXISTS "${role}"`)
}

test.beforeEach(clean)
test.after(async () => {
    await clean()
    await admin.close()
})

function createFolder(t) {
    const folder = mkdtempSync(join(tmpdir(), 'vaxenping-tools-'))

    t.after(() => rmSync(folder, { recursive: true, force: true, maxRetries: 10 }))

    return folder
}

function createMigrations(t, extra = {}) {
    const dir = createFolder(t)

    copyMigrations(join(repo, 'prisma/migrations'), dir)

    for (const [migration, sql] of Object.entries(extra)) {
        mkdirSync(join(dir, migration))
        writeFileSync(join(dir, migration, 'migration.sql'), sql)
    }

    return dir
}

function open(t) {
    const connection = connect(databaseUrl)

    t.after(() => connection.close())

    return connection
}

async function query(sql, url = databaseUrl) {
    const client = new pg.Client({ connectionString: url })

    await client.connect()

    try {
        return (await client.query(sql)).rows
    } finally {
        await client.end()
    }
}

const readRows = () => query('SELECT * FROM "_prisma_migrations" ORDER BY migration_name')
const readUsers = async () => (await query('SELECT username FROM "User" ORDER BY username')).map(row => row.username)
const readLeftovers = async () => (await admin.pool.query(
    'SELECT datname FROM pg_database WHERE datname = ANY($1)',
    [[`${name}_geri`, `${name}_eski`]]
)).rows

async function addNamedUser(username) {
    const { db, close } = connect(databaseUrl)

    await addUser(db, { username })
    await close()
}

async function runNode(args, env = {}) {
    const child = spawn(process.execPath, args, {
        env: { SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, ...env }
    })
    const [stdout, stderr, [code]] = await Promise.all([
        text(child.stdout),
        text(child.stderr),
        new Promise(resolve => child.on('close', (...result) => resolve(result)))
    ])

    return { code, stdout, stderr }
}

test('The setup creates role and database, and can run again', async () => {
    const readRole = async () => (await admin.pool.query('SELECT * FROM pg_authid WHERE rolname = $1', [role])).rows[0]
    const login = url => query('SELECT current_user AS name', url)

    await setUp(databaseUrl, adminUrl)

    const first = await readRole()
    const { rows: [database] } = await admin.pool.query(
        'SELECT pg_get_userbyid(datdba) AS owner FROM pg_database WHERE datname = $1',
        [name]
    )

    assert.deepEqual(
        [first.rolcanlogin, first.rolsuper, first.rolcreatedb, first.rolcreaterole],
        [true, false, false, false]
    )
    assert.equal(database.owner, role)
    assert.deepEqual(await login(databaseUrl), [{ name: role }])

    await setUp(databaseUrl, adminUrl)
    assert.deepEqual(await login(databaseUrl), [{ name: role }])

    const beforeChange = await readRole()

    await setUp(urlWith('second'), adminUrl)
    assert.deepEqual(await login(urlWith('second')), [{ name: role }])

    const usesPasswords = await login(urlWith('wrong')).then(() => false, error => error.code === '28P01')

    if (usesPasswords) await assert.rejects(login(databaseUrl), { code: '28P01' })
    else assert.notEqual((await readRole()).rolpassword, beforeChange.rolpassword)
})

test('A fresh database gets all migrations and a second run does nothing', async (t) => {
    const dir = createMigrations(t)
    const names = readdirSync(dir).sort()
    const applied = []

    await setUp(databaseUrl, adminUrl)
    assert.equal(await countPending(databaseUrl, dir), names.length)
    assert.deepEqual(
        await query('SELECT to_regclass(\'_prisma_migrations\') AS "table"'),
        [{ table: null }]
    )
    assert.deepEqual(await migrate(databaseUrl, dir, { onApplied: migration => applied.push(migration) }), names)
    assert.deepEqual(applied, names)
    assert.equal(await countPending(databaseUrl, dir), 0)

    const rows = await readRows()

    assert.deepEqual(rows.map(row => row.migration_name), names)

    for (const row of rows) {
        const file = readFileSync(join(dir, row.migration_name, 'migration.sql'))

        assert.equal(file.includes('\r'), false)
        assert.equal(row.checksum, createHash('sha256').update(file).digest('hex'))
        assert.equal(row.applied_steps_count, 1)
        assert.ok(row.finished_at >= row.started_at)
    }

    assert.deepEqual(await migrate(databaseUrl, dir), [])
    assert.deepEqual(await readRows(), rows)
})

test('A failing migration leaves no trace', async (t) => {
    const names = readdirSync(createMigrations(t)).sort()
    const dir = createMigrations(t, { '29990101000000_broken': 'CREATE TABLE "Trace" (); SELECT 1/0;' })

    await setUp(databaseUrl, adminUrl)
    await assert.rejects(migrate(databaseUrl, dir), {
        message: 'The migration 29990101000000_broken failed (22012)'
    })

    assert.deepEqual(await query('SELECT to_regclass(\'"Trace"\') AS "table"'), [{ table: null }])
    assert.deepEqual((await readRows()).map(row => row.migration_name), names)
    assert.equal(await countPending(databaseUrl, dir), 1)
})

test('An unfinished migration is refused until it is rolled back', async (t) => {
    const extra = '29990101000000_extra'
    const dir = createMigrations(t, { [extra]: 'CREATE TABLE "Extra" ();' })

    await setUp(databaseUrl, adminUrl)
    await migrate(databaseUrl, createMigrations(t))
    await query(`INSERT INTO "_prisma_migrations" (id, checksum, migration_name) VALUES ('x', 'x', '${extra}')`)

    await assert.rejects(migrate(databaseUrl, dir), new RegExp(extra))
    await assert.rejects(countPending(databaseUrl, dir), new RegExp(extra))

    await query('UPDATE "_prisma_migrations" SET rolled_back_at = now() WHERE id = \'x\'')
    assert.equal(await countPending(databaseUrl, dir), 1)
    assert.deepEqual(await migrate(databaseUrl, dir), [extra])
    assert.equal(await countPending(databaseUrl, dir), 0)
})

test('A newer database is refused', async (t) => {
    const dir = createMigrations(t)

    await setUp(databaseUrl, adminUrl)
    await migrate(databaseUrl, dir)
    await query(`INSERT INTO "_prisma_migrations" (id, checksum, migration_name, finished_at)
        VALUES ('x', 'x', '29990101000000_future', now())`)

    await assert.rejects(migrate(databaseUrl, dir), /29990101000000_future/)
    await assert.rejects(countPending(databaseUrl, dir), /29990101000000_future/)
})

test('Two runs at once apply everything once', async (t) => {
    const dir = createMigrations(t)

    await setUp(databaseUrl, adminUrl)

    const results = await Promise.all([migrate(databaseUrl, dir), migrate(databaseUrl, dir)])

    assert.deepEqual(results.flat().sort(), readdirSync(dir).sort())
})

test('Prisma accepts our result', async (t) => {
    await setUp(databaseUrl, adminUrl)
    await migrate(databaseUrl, createMigrations(t))

    const rows = await readRows()

    await runPrisma(['migrate', 'deploy'], databaseUrl)
    await runPrisma(['migrate', 'status'], databaseUrl)
    assert.deepEqual(await readRows(), rows)
})

test('We accept the result of Prisma', async (t) => {
    const dir = createMigrations(t)

    await setUp(databaseUrl, adminUrl)
    await runPrisma(['migrate', 'deploy'], databaseUrl)

    assert.equal(await countPending(databaseUrl, dir), 0)
    assert.deepEqual(await migrate(databaseUrl, dir), [])
})

async function createBackup(t) {
    const dir = createMigrations(t)
    const folder = join(createFolder(t), 'ığş yedek')

    await setUp(databaseUrl, adminUrl)
    await migrate(databaseUrl, dir)
    await addNamedUser('Çağrı Işık')

    const file = await backUp(databaseUrl, 'gece', folder, binDir, new Date('2027-02-03T04:05:06Z'))

    assert.equal(file, join(folder, 'gece-2027-02-03_04-05-06.dump'))
    assert.deepEqual(readdirSync(folder), ['gece-2027-02-03_04-05-06.dump'])
    await query('DELETE FROM "User"')
    await addNamedUser('later')

    return { dir, file }
}

test('Backup and restore bring the data back', withPrograms, async (t) => {
    const { dir, file } = await createBackup(t)
    const { pool } = open(t)

    await pool.query('SELECT 1')
    await admin.pool.query(`CREATE DATABASE "${name}_geri"`)
    await admin.pool.query(`CREATE DATABASE "${name}_eski"`)
    await restore(databaseUrl, adminUrl, file, binDir)

    assert.deepEqual(await readUsers(), ['Çağrı Işık'])
    assert.deepEqual(await readLeftovers(), [])
    assert.equal(await countPending(databaseUrl, dir), 0)

    const { rows: [database] } = await admin.pool.query(
        'SELECT pg_get_userbyid(datdba) AS owner FROM pg_database WHERE datname = $1',
        [name]
    )
    const owners = await query('SELECT DISTINCT tableowner FROM pg_tables WHERE schemaname = \'public\'')

    assert.equal(database.owner, role)
    assert.deepEqual(owners, [{ tableowner: role }])
})

test('A broken backup changes nothing', withPrograms, async (t) => {
    const { file } = await createBackup(t)

    truncateSync(file, Math.floor(statSync(file).size / 2))
    await assert.rejects(restore(databaseUrl, adminUrl, file, binDir), { message: /^pg_restore ended with code \d+$/ })

    assert.deepEqual(await readUsers(), ['later'])
    assert.deepEqual(await readLeftovers(), [])
})

async function holdConnection(database) {
    const url = new URL(adminUrl)

    url.pathname = `/${database}`

    while (true) {
        const client = new pg.Client({ connectionString: url.href })

        client.on('error', () => {})

        try {
            await client.connect()

            return client
        } catch (error) {
            if (error.code !== '3D000') throw error
        }
    }
}

test('A failed exchange of the databases changes nothing', withPrograms, async (t) => {
    const { dir, file } = await createBackup(t)
    const held = holdConnection(`${name}_geri`)

    await assert.rejects(restore(databaseUrl, adminUrl, file, binDir), { code: '55006' })
    await (await held).end().catch(() => {})

    assert.deepEqual(await readUsers(), ['later'])
    assert.deepEqual(await readLeftovers(), [])
    assert.equal(await countPending(databaseUrl, dir), 0)
    await addNamedUser('after')
    assert.deepEqual(await readUsers(), ['after', 'later'])
})

test('The new backup is kept even if the clock was set back', withPrograms, async (t) => {
    const folder = createFolder(t)
    const later = Array.from({ length: 7 }, (_, index) => `gece-2028-01-0${index + 1}_01-15-00.dump`)

    for (const backup of later) writeFileSync(join(folder, backup), '')
    await setUp(databaseUrl, adminUrl)

    const file = await backUp(databaseUrl, 'gece', folder, binDir, new Date('2027-02-03T04:05:06Z'))

    assert.equal(existsSync(file), true)
})

test('Partial files are removed before a new backup starts', async (t) => {
    const folder = createFolder(t)
    const other = 'guncelleme-2027-01-01_01-15-00.dump.partial-1'

    writeFileSync(join(folder, 'gece-2027-01-01_01-15-00.dump.partial-1'), '')
    writeFileSync(join(folder, other), '')
    await setUp(databaseUrl, adminUrl)
    await assert.rejects(backUp(databaseUrl, 'gece', folder, createFolder(t)), /pg_dump/)

    assert.deepEqual(readdirSync(folder), [other])
})

test('A failed backup leaves no file and keeps the old ones', withPrograms, async (t) => {
    const programs = createFolder(t)
    const folder = createFolder(t)
    const nights = Array.from({ length: 9 }, (_, index) => `gece-2026-01-0${index + 1}_01-15-00.dump`)

    for (const file of readdirSync(binDir)) {
        if (file === 'pg_dump.exe' || (file.endsWith('.dll') && !/^(icu|wx)/.test(file))) {
            copyFileSync(join(binDir, file), join(programs, file))
        }
    }

    for (const night of nights) writeFileSync(join(folder, night), '')
    await setUp(databaseUrl, adminUrl)
    await assert.rejects(backUp(databaseUrl, 'gece', folder, programs), /pg_restore/)
    assert.deepEqual(readdirSync(folder), nights)

    await backUp(databaseUrl, 'gece', folder, binDir)
    assert.equal(readdirSync(folder).length, 7)
})

test('An unknown kind of backup is refused', async (t) => {
    await assert.rejects(backUp(databaseUrl, '../x', createFolder(t), binDir), /kind/)
})

test('Errors hide the password', async () => {
    const url = new URL(databaseUrl)

    url.username = `${role}_missing`
    url.password = 'very-secret'

    const { code, stdout, stderr } = await runNode([join(tools, 'setup.mjs')], {
        DATABASE_URL: databaseUrl,
        DATABASE_ADMIN_URL: url.href
    })

    assert.equal(code, 1)
    assert.equal(stdout, '')
    assert.match(stderr, /^The database answered with an error \(28\w{3}\)\n$/)
})

test('Every tool uses the settings file and not the variables of the machine', withPrograms, async (t) => {
    const folder = createFolder(t)
    const dir = createMigrations(t)
    const names = readdirSync(dir).sort()
    const backups = join(folder, 'yedek')
    const logFile = join(folder, 'yedek.log')
    const userFile = join(folder, 'ayarlar.env')
    const adminFile = join(folder, 'yonetici.env')
    const outer = {
        DATABASE_URL: 'postgresql://outer:outer-secret@127.0.0.1:1/outer',
        DATABASE_ADMIN_URL: 'postgresql://outer:outer-secret@127.0.0.1:1/outer',
        PGHOST: 'outer.invalid',
        PGPORT: '1',
        PGDATABASE: 'outer',
        PGOPTIONS: '-c search_path=outer',
        PGSSLMODE: 'require',
        NUXT_PUBLIC_REGISTRATION_ENABLED: 'true'
    }
    const run = async (tool, ...args) => {
        const script = tool === 'grant-admin.mjs' ? join(repo, 'scripts', tool) : join(tools, tool)

        return runNode([`--env-file=${userFile}`, `--env-file=${adminFile}`, script, ...args], outer)
    }
    const runOk = async (...args) => {
        const { code, stdout, stderr } = await run(...args)

        assert.deepEqual([code, stderr], [0, ''], args[0])

        return stdout
    }

    writeFileSync(userFile, `\uFEFF# x\r\nDATABASE_URL="${databaseUrl}"\r\nNUXT_PUBLIC_REGISTRATION_ENABLED=\r\n`)
    writeFileSync(adminFile, `# x\nDATABASE_ADMIN_URL="${adminUrl}"\n`)

    assert.equal(await runOk('describe-settings.mjs'), '{"mail":false,"registration":false,"blocked":[]}\n')
    assert.equal(await runOk('setup.mjs'), '')
    assert.equal(await runOk('migrate.mjs', dir, '--pending'), `${names.length}\n`)
    assert.equal(await runOk('migrate.mjs', dir), names.map(migration => `${migration}\n`).join(''))
    await addNamedUser('owner')

    const file = (await runOk('backup.mjs', 'guncelleme', backups, binDir, logFile)).trimEnd()

    assert.match(file, /guncelleme-\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d\.dump$/)
    assert.deepEqual(readdirSync(backups).map(backup => join(backups, backup)), [file])
    await query('DELETE FROM "User"')
    assert.equal(await runOk('restore.mjs', file, binDir), '')
    assert.deepEqual(await readUsers(), ['owner'])
    assert.match(await runOk('grant-admin.mjs', 'owner'), /^owner .*\n$/)

    const failed = await run('backup.mjs', 'gece', backups, folder, logFile)
    const lines = readFileSync(logFile, 'utf8').trimEnd().split('\n')

    assert.deepEqual([failed.code, failed.stdout], [1, ''])
    assert.match(failed.stderr, /^pg_dump could not be started \(ENOENT\)\n$/)
    assert.equal(lines.length, 2)
    assert.match(lines[0], /^\d{4}-\S+Z .*guncelleme-.*\.dump$/)
    assert.match(lines[1], /^\d{4}-\S+Z .*pg_dump could not be started/)
})

test('A user becomes an active admin', async (t) => {
    const script = join(repo, 'scripts/grant-admin.mjs')

    await setUp(databaseUrl, adminUrl)
    await migrate(databaseUrl, createMigrations(t))
    await addNamedUser('owner')
    await query('UPDATE "User" SET "isActive" = false')

    const env = { DATABASE_URL: databaseUrl }
    const unknown = await runNode([script, 'nobody'], env)

    assert.deepEqual([unknown.code, unknown.stderr], [1, 'User not found\n'])
    assert.equal((await runNode([script, 'owner'], env)).code, 0)
    assert.deepEqual(await query('SELECT role, "isActive" FROM "User"'), [{ role: 'ADMIN', isActive: true }])
})

test('In the repository a variable that is already set wins over the file', async (t) => {
    const file = join(createFolder(t), 'x.env')

    writeFileSync(file, 'DATABASE_URL=postgresql://outer@127.0.0.1:1/outer\n')
    await setUp(databaseUrl, adminUrl)
    await migrate(databaseUrl, createMigrations(t))
    await addNamedUser('owner')

    const args = [`--env-file-if-exists=${file}`, join(repo, 'scripts/grant-admin.mjs'), 'owner']

    assert.equal((await runNode(args, { DATABASE_URL: databaseUrl })).code, 0)
    assert.equal((await runNode(args)).code, 1)
})

test('A tool waits for a database that is starting', async () => {
    const { connect: connectTool } = await import('../../deploy/windows/program/tools/connection.mjs')
    const started = Date.now()

    await assert.rejects(
        connectTool('postgresql://a:b@127.0.0.1:1/c', { waitMs: 1200 }),
        { code: 'ECONNREFUSED' }
    )
    assert.ok(Date.now() - started >= 1000)
})
