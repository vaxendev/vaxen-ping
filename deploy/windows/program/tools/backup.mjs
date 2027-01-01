import { randomUUID } from 'node:crypto'
import { appendFileSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { basename, join } from 'node:path'
import { connect, connectionArguments, describeError, readSettings, runPostgres, runTool, ToolError } from './connection.mjs'

const KEPT = 7
const KINDS = ['gece', 'guncelleme']

const isPartial = (name, kind) => name.startsWith(`${kind}-`) && name.includes('.partial-')

export function outdatedBackups(names, kind) {
    const complete = new RegExp(`^${kind}-\\d{4}-\\d\\d-\\d\\d_\\d\\d-\\d\\d-\\d\\d\\.dump$`)

    return [
        ...names.filter(name => complete.test(name)).sort().slice(0, -KEPT),
        ...names.filter(name => isPartial(name, kind))
    ]
}

function removeFiles(folder, names) {
    for (const name of names) {
        try {
            rmSync(join(folder, name), { force: true })
        } catch {
            continue
        }
    }
}

export async function backUp(databaseUrl, kind, folder, binDir, now = new Date()) {
    if (!KINDS.includes(kind)) throw new ToolError('Unknown kind of backup')

    const client = await connect(databaseUrl)

    await client.end()
    mkdirSync(folder, { recursive: true })
    removeFiles(folder, readdirSync(folder).filter(name => isPartial(name, kind)))

    const time = now.toISOString().slice(0, 19).replace('T', '_').replaceAll(':', '-')
    const target = join(folder, `${kind}-${time}.dump`)
    const partial = `${target}.partial-${randomUUID()}`

    try {
        await runPostgres(
            binDir,
            'pg_dump',
            [...connectionArguments(databaseUrl), '--format=custom', `--file=${partial}`],
            databaseUrl
        )
        await runPostgres(binDir, 'pg_restore', ['--list', partial], databaseUrl)
        renameSync(partial, target)
    } finally {
        rmSync(partial, { force: true })
    }

    removeFiles(folder, outdatedBackups(readdirSync(folder), kind).filter(name => name !== basename(target)))

    return target
}

if (import.meta.main) {
    await runTool(async () => {
        const [kind, folder, binDir, logFile] = process.argv.slice(2)

        if (!binDir) throw new ToolError('Usage: backup.mjs <gece|guncelleme> <backupDir> <pgBinDir> [logFile]')

        const log = (text) => {
            if (!logFile) return

            try {
                appendFileSync(logFile, `${new Date().toISOString()} ${text}\n`)
            } catch {
                return
            }
        }

        try {
            const file = await backUp(readSettings().DATABASE_URL, kind, folder, binDir)

            console.log(file)
            log(`Backup written and checked: ${file}`)
        } catch (error) {
            log(`No backup was made: ${describeError(error)}`)
            throw error
        }
    })
}
