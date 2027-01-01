import { connect, connectionArguments, readSettings, readTarget, runPostgres, runTool, ToolError } from './connection.mjs'

export async function restore(databaseUrl, adminUrl, dumpFile, binDir) {
    const { user, database } = readTarget(databaseUrl)
    const client = await connect(adminUrl)
    const [current, fresh, replaced] = [database, `${database}_geri`, `${database}_eski`]
        .map(name => client.escapeIdentifier(name))
    const drop = name => client.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`)

    try {
        await drop(fresh)
        await drop(replaced)
        await client.query(`CREATE DATABASE ${fresh} OWNER ${client.escapeIdentifier(user)} TEMPLATE template0`)

        try {
            await runPostgres(binDir, 'pg_restore', [
                ...connectionArguments(databaseUrl, `${database}_geri`),
                '--no-owner',
                '--exit-on-error',
                '--single-transaction',
                dumpFile
            ], databaseUrl)
            await client.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1', [database])
            await client.query('BEGIN')
            await client.query(`ALTER DATABASE ${current} RENAME TO ${replaced}`)
            await client.query(`ALTER DATABASE ${fresh} RENAME TO ${current}`)
            await client.query('COMMIT')
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {})
            await drop(fresh).catch(() => {})
            throw error
        }

        await drop(replaced).catch(() => {})
    } finally {
        await client.end()
    }
}

if (import.meta.main) {
    await runTool(async () => {
        const [dumpFile, binDir] = process.argv.slice(2)

        if (!binDir) throw new ToolError('Usage: restore.mjs <dumpFile> <pgBinDir>')

        const { DATABASE_URL, DATABASE_ADMIN_URL } = readSettings()

        await restore(DATABASE_URL, DATABASE_ADMIN_URL, dumpFile, binDir)
    })
}
