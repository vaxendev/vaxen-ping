import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { parseEnv } from 'node:util'
import pg from 'pg'

const WAIT_MS = 60_000
const RETRY_MS = 500
const STARTING = ['ECONNREFUSED', '57P03']
const ENV_FILE = '--env-file='
const PASSED_ON = ['SystemRoot', 'TEMP', 'TMP']

export class ToolError extends Error {}

export function readSettings(args = process.execArgv, env = process.env) {
    for (const name of Object.keys(env)) {
        if (/^PG/i.test(name)) delete env[name]
    }

    const files = args.filter(arg => arg.startsWith(ENV_FILE)).map(arg => arg.slice(ENV_FILE.length))

    return files.length > 0
        ? Object.assign({}, ...files.map(file => parseEnv(readFileSync(file, 'utf8'))))
        : env
}

export function readTarget(url) {
    try {
        const { hostname, port, username, password, pathname } = new URL(url)

        return {
            host: hostname,
            port: port || '5432',
            user: decodeURIComponent(username),
            password: decodeURIComponent(password),
            database: decodeURIComponent(pathname.slice(1))
        }
    } catch {
        throw new ToolError('The database address is missing or not valid')
    }
}

export async function connect(url, { database, waitMs = WAIT_MS } = {}) {
    const target = readTarget(url)
    const end = Date.now() + waitMs

    while (true) {
        const client = new pg.Client({ ...target, database: database ?? target.database })

        client.on('error', () => {})

        try {
            await client.connect()

            return client
        } catch (error) {
            await client.end().catch(() => {})
            if (!STARTING.includes(error.code) || Date.now() >= end) throw error
        }

        await sleep(RETRY_MS)
    }
}

export function postgresEnvironment(url, env = process.env) {
    return {
        ...Object.fromEntries(PASSED_ON.filter(name => env[name]).map(name => [name, env[name]])),
        PGPASSWORD: readTarget(url).password
    }
}

export function connectionArguments(url, database = readTarget(url).database) {
    const { host, port, user } = readTarget(url)

    return ['--no-password', `--host=${host}`, `--port=${port}`, `--username=${user}`, `--dbname=${database}`]
}

export function runPostgres(binDir, name, args, url) {
    return new Promise((resolve, reject) => {
        const child = spawn(join(binDir, `${name}.exe`), args, {
            env: postgresEnvironment(url),
            stdio: 'ignore',
            windowsHide: true
        })

        child.on('error', error => reject(new ToolError(`${name} could not be started (${error.code})`)))
        child.on('close', (code) => {
            if (code === 0) resolve()
            else reject(new ToolError(`${name} ended with code ${code}`))
        })
    })
}

export function describeError(error) {
    if (error instanceof ToolError) return error.message

    const source = error instanceof pg.DatabaseError ? 'The database answered with an error' : 'The tool failed'

    return `${source} (${error.code ?? error.name})`
}

export async function runTool(work) {
    try {
        await work()
    } catch (error) {
        console.error(describeError(error))
        process.exitCode = 1
    }
}
