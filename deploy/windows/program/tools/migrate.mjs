import { createHash, randomUUID } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { connect, readSettings, runTool, ToolError } from './connection.mjs'

const LOCK_ID = 72707369
const LOCK_WAIT_MS = 60_000
const LOCK_RETRY_MS = 500

const CREATE_TABLE = `
    CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
        "id" VARCHAR(36) PRIMARY KEY NOT NULL,
        "checksum" VARCHAR(64) NOT NULL,
        "finished_at" TIMESTAMPTZ,
        "migration_name" VARCHAR(255) NOT NULL,
        "logs" TEXT,
        "rolled_back_at" TIMESTAMPTZ,
        "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "applied_steps_count" INTEGER NOT NULL DEFAULT 0
    )
`

async function findPending(client, dir) {
    const entries = await readdir(dir, { withFileTypes: true })
    const names = entries.filter(entry => entry.isDirectory()).map(entry => entry.name).sort()
    const { rows: [{ exists }] } = await client.query(
        'SELECT to_regclass(\'"_prisma_migrations"\') IS NOT NULL AS exists'
    )

    if (!exists) return names

    const { rows } = await client.query(
        'SELECT migration_name AS name, finished_at FROM "_prisma_migrations" WHERE rolled_back_at IS NULL'
    )
    const unfinished = rows.find(row => !row.finished_at)
    const unknown = rows.find(row => !names.includes(row.name))

    if (unfinished) throw new ToolError(`The migration ${unfinished.name} was started but not finished`)
    if (unknown) throw new ToolError(`The database has the migration ${unknown.name}, which this version does not know`)

    const applied = new Set(rows.map(row => row.name))

    return names.filter(name => !applied.has(name))
}

async function lock(client) {
    const end = Date.now() + LOCK_WAIT_MS

    while (true) {
        const { rows: [{ locked }] } = await client.query('SELECT pg_try_advisory_lock($1) AS locked', [LOCK_ID])

        if (locked) return
        if (Date.now() >= end) throw new ToolError('Another migration is still running')

        await sleep(LOCK_RETRY_MS)
    }
}

async function apply(client, dir, name) {
    const sql = await readFile(join(dir, name, 'migration.sql'))
    const checksum = createHash('sha256').update(sql).digest('hex')

    try {
        await client.query('BEGIN')
        await client.query(sql.toString())
        await client.query(
            `INSERT INTO "_prisma_migrations" (id, checksum, migration_name, finished_at, applied_steps_count)
            VALUES ($1, $2, $3, clock_timestamp(), 1)`,
            [randomUUID(), checksum, name]
        )
        await client.query('COMMIT')
    } catch (error) {
        await client.query('ROLLBACK').catch(() => {})
        throw new ToolError(`The migration ${name} failed (${error.code ?? error.name})`)
    }
}

export async function countPending(databaseUrl, dir) {
    const client = await connect(databaseUrl)

    try {
        return (await findPending(client, dir)).length
    } finally {
        await client.end()
    }
}

export async function migrate(databaseUrl, dir, { onApplied = () => {} } = {}) {
    const client = await connect(databaseUrl)

    try {
        await lock(client)
        await client.query(CREATE_TABLE)

        const pending = await findPending(client, dir)

        for (const name of pending) {
            await apply(client, dir, name)
            onApplied(name)
        }

        return pending
    } finally {
        await client.end()
    }
}

if (import.meta.main) {
    await runTool(async () => {
        const [dir, option] = process.argv.slice(2)

        if (!dir || (option && option !== '--pending')) {
            throw new ToolError('Usage: migrate.mjs <migrationsDir> [--pending]')
        }

        const { DATABASE_URL } = readSettings()

        if (option) console.log(await countPending(DATABASE_URL, dir))
        else await migrate(DATABASE_URL, dir, { onApplied: name => console.log(name) })
    })
}
