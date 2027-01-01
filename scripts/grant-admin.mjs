import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import pg from 'pg'

const username = process.argv[2]?.trim()

if (!username) {
    console.error('Usage: pnpm admin:grant <username>')
    process.exit(1)
}

const option = process.execArgv.find(arg => arg.startsWith('--env-file='))
let databaseUrl = process.env.DATABASE_URL

if (option) {
    databaseUrl = parseEnv(readFileSync(option.slice('--env-file='.length), 'utf8')).DATABASE_URL

    for (const name of Object.keys(process.env)) {
        if (/^PG/i.test(name)) delete process.env[name]
    }
}

if (!databaseUrl) {
    console.error('DATABASE_URL is not set')
    process.exit(1)
}

const client = new pg.Client({ connectionString: databaseUrl })

try {
    await client.connect()

    const { rowCount } = await client.query(
        `UPDATE "User" SET role = 'ADMIN', "isActive" = true WHERE username = $1`,
        [username]
    )

    if (rowCount) {
        console.log(`${username} is an admin and the account is active`)
    } else {
        console.error('User not found')
        process.exitCode = 1
    }
} catch (error) {
    console.error(`Could not update the database (${error.code ?? error.name})`)
    process.exitCode = 1
} finally {
    await client.end().catch(() => {})
}
