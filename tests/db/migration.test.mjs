import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { addDelivery, addEndpoint, addUser, connect, getTestUrl, openTestDatabase, reset, runPrisma } from './helpers.mjs'

const migrations = new URL('../../prisma/migrations/', import.meta.url)
const MIGRATION = '20270101120000_without_redis'

const readMigration = name => readFile(new URL(`${name}/migration.sql`, migrations), 'utf8')

const { db, pool, close } = await openTestDatabase()

test.beforeEach(() => reset(db))
test.after(async () => {
    await reset(db)
    await close()
})

test('The migrations and the Prisma schema agree', async () => {
    await runPrisma([
        'migrate', 'diff',
        '--from-config-datasource',
        '--to-schema', 'prisma/schema.prisma',
        '--exit-code'
    ], getTestUrl())
})

test('The migration keeps existing rows', async (t) => {
    const url = new URL(getTestUrl())
    const name = decodeURIComponent(url.pathname.slice(1)).replace(/_test$/, '_upgrade_test')
    const drop = () => pool.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`)

    url.pathname = `/${name}`
    await drop()
    await pool.query(`CREATE DATABASE "${name}"`)

    const old = connect(url.href)

    t.after(async () => {
        await old.close()
        await drop()
    })

    const entries = await readdir(migrations, { withFileTypes: true })
    const earlier = entries
        .filter(entry => entry.isDirectory() && entry.name < MIGRATION)
        .map(entry => entry.name)
        .sort()

    assert.ok(earlier.length > 0)
    for (const migration of earlier) await old.pool.query(await readMigration(migration))

    const userId = await addUser(old.db)
    const endpointId = await addEndpoint(old.db, { userId, lastCheckAt: { secondsAgo: 60 } })
    await addDelivery(old.db, { userId, endpointId })

    const readRows = async () => ({
        users: await old.db.$queryRaw`SELECT * FROM "User"`,
        endpoints: await old.db.$queryRaw`SELECT * FROM "Endpoint"`,
        deliveries: await old.db.$queryRaw`SELECT * FROM "WebhookDelivery"`
    })
    const before = await readRows()

    await old.pool.query(await readMigration(MIGRATION))

    assert.equal(before.deliveries[0].status, 'PENDING')
    assert.deepEqual(await readRows(), {
        users: before.users,
        endpoints: before.endpoints.map(row => ({ ...row, checkLockToken: null, checkLockedUntil: null })),
        deliveries: before.deliveries.map(row => ({ ...row, nextAttemptAt: null, lockedUntil: null }))
    })
})

test('A database whose name does not end in _test is refused', async () => {
    await assert.rejects(openTestDatabase({ url: 'postgresql://test@127.0.0.1:1/other' }), /must end in _test/)
})
