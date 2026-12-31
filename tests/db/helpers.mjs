import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import net from 'node:net'
import { devNull } from 'node:os'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import pg from 'pg'

const root = fileURLToPath(new URL('../../', import.meta.url))
const prismaCli = fileURLToPath(new URL('../../node_modules/prisma/build/index.js', import.meta.url))
const TIMESTAMP_OID = 1114

let migration

export function getTestUrl(url = process.env.TEST_DATABASE_URL) {
    if (!url) throw new Error('TEST_DATABASE_URL is not set')

    if (!decodeURIComponent(new URL(url).pathname).endsWith('_test')) {
        throw new Error('The name of the test database must end in _test')
    }

    return url
}

export const getPrismaEnv = url => ({
    ...process.env,
    DATABASE_URL: getTestUrl(url),
    DOTENV_PATH: devNull,
    DOTENV_CONFIG_PATH: devNull,
    DOTENV_OVERRIDE: 'false',
    DOTENV_CONFIG_OVERRIDE: 'false'
})

export async function runPrisma(args, url) {
    try {
        await promisify(execFile)(process.execPath, [prismaCli, ...args], {
            cwd: root,
            env: getPrismaEnv(url)
        })
    } catch (error) {
        const output = `${error.stdout}\n${error.stderr}`.replaceAll(url, '<database>')

        throw new Error(`prisma ${args.join(' ')} exited with ${error.code}\n${output}`)
    }
}

export function connect(url, timezone) {
    const pool = new pg.Pool({
        connectionString: getTestUrl(url),
        options: timezone && `-c TimeZone=${timezone}`,
        types: {
            getTypeParser: (oid, format) => oid === TIMESTAMP_OID
                ? value => new Date(`${value.replace(' ', 'T')}Z`)
                : pg.types.getTypeParser(oid, format)
        }
    })

    pool.on('error', () => {})

    const query = (strings, values) =>
        pool.query(strings.reduce((sql, part, index) => `${sql}$${index}${part}`), values)

    return {
        db: {
            $queryRaw: async (strings, ...values) => (await query(strings, values)).rows,
            $executeRaw: async (strings, ...values) => (await query(strings, values)).rowCount
        },
        pool,
        close: () => pool.end()
    }
}

export async function openTestDatabase({ timezone, url } = {}) {
    const testUrl = getTestUrl(url)

    migration ??= runPrisma(['migrate', 'deploy'], testUrl)
    await migration

    return connect(testUrl, timezone)
}

export async function reset(db) {
    await db.$executeRaw`TRUNCATE "User", "RateLimit" CASCADE`
}

const isTime = value => typeof value?.secondsAgo === 'number'

async function insert(db, table, values) {
    const row = { id: randomUUID(), ...values }
    const names = Object.keys(row)
    const strings = [`INSERT INTO "${table}" (${names.map(name => `"${name}"`).join(', ')}) VALUES (`]

    names.forEach((name, index) => {
        if (isTime(row[name])) {
            strings[index] += '(now() AT TIME ZONE \'UTC\') - '
            strings.push('::double precision * interval \'1 second\'')
        } else {
            strings.push('')
        }

        strings[index + 1] += index < names.length - 1 ? ', ' : ')'
    })

    await db.$executeRaw(strings, ...Object.values(row).map(value => isTime(value) ? value.secondsAgo : value))

    return row.id
}

const now = { secondsAgo: 0 }

export function addUser(db, values = {}) {
    const name = `user-${randomUUID()}`

    return insert(db, 'User', {
        username: name,
        email: `${name}@example.com`,
        passwordHash: 'hash',
        createdAt: now,
        updatedAt: now,
        ...values
    })
}

export async function addEndpoint(db, values = {}) {
    return insert(db, 'Endpoint', {
        userId: values.userId ?? await addUser(db),
        name: 'Endpoint',
        url: 'https://example.com',
        createdAt: now,
        updatedAt: now,
        ...values
    })
}

export async function addDelivery(db, values = {}) {
    return insert(db, 'WebhookDelivery', {
        userId: values.userId ?? await addUser(db),
        event: 'ENDPOINT_OFFLINE',
        payload: {},
        createdAt: now,
        ...values
    })
}

export async function startDatabaseProxy(targetUrl) {
    const target = new URL(targetUrl)
    const sockets = new Set()
    let isSilent = false

    const server = net.createServer((client) => {
        if (isSilent) {
            sockets.add(client)
            client.on('error', () => {})
            client.on('close', () => sockets.delete(client))
            client.resume()
            return
        }

        const upstream = net.connect(Number(target.port || 5432), target.hostname)

        for (const [socket, other] of [[client, upstream], [upstream, client]]) {
            sockets.add(socket)
            socket.on('error', () => {})
            socket.on('close', () => {
                sockets.delete(socket)
                other.destroy()
            })
            socket.pipe(other)
        }
    })

    const listen = async (port) => {
        server.listen(port, '127.0.0.1')
        await once(server, 'listening')
    }

    const stop = async () => {
        if (!server.listening) return

        const closed = once(server, 'close')

        server.close()
        for (const socket of sockets) socket.destroy()
        await closed
    }

    const silence = () => {
        isSilent = true

        for (const socket of sockets) {
            socket.unpipe()
            socket.resume()
        }
    }

    const answerNewConnections = () => {
        isSilent = false
    }

    await listen(0)

    const { port } = server.address()
    const url = new URL(targetUrl)

    url.hostname = '127.0.0.1'
    url.port = String(port)

    return { url: url.href, stop, start: () => listen(port), silence, answerNewConnections, close: stop }
}
