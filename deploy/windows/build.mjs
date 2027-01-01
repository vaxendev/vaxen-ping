import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export function copyMigrations(from, to) {
    for (const entry of readdirSync(from, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue

        const source = join(from, entry.name, 'migration.sql')

        if (!existsSync(source)) throw new Error(`${source} is missing`)

        mkdirSync(join(to, entry.name), { recursive: true })
        writeFileSync(join(to, entry.name, 'migration.sql'), readFileSync(source, 'utf8').replaceAll('\r\n', '\n'))
    }
}
