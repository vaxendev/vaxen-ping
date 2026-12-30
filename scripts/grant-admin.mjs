import 'dotenv/config'
import pg from 'pg'

const username = process.argv[2]?.trim()

if (!username) {
    console.error('Usage: pnpm admin:grant <username>')
    process.exit(1)
}

if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is not set')
    process.exit(1)
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL })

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
