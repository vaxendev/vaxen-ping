import { connect, readSettings, readTarget, runTool } from './connection.mjs'

export async function setUp(databaseUrl, adminUrl) {
    const { user, password, database } = readTarget(databaseUrl)
    const client = await connect(adminUrl)

    try {
        await client.query('SET log_min_error_statement = \'panic\'')
        await client.query('SET log_statement = \'none\'')

        const role = client.escapeIdentifier(user)
        const roles = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [user])

        await client.query(`${roles.rowCount ? 'ALTER' : 'CREATE'} ROLE ${role}
            LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD ${client.escapeLiteral(password)}`)

        const databases = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [database])

        if (!databases.rowCount) {
            await client.query(
                `CREATE DATABASE ${client.escapeIdentifier(database)} OWNER ${role} TEMPLATE template0`
            )
        }
    } finally {
        await client.end()
    }
}

if (import.meta.main) {
    await runTool(async () => {
        const settings = readSettings()

        await setUp(settings.DATABASE_URL, settings.DATABASE_ADMIN_URL)
    })
}
