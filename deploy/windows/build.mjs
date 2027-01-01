import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'

const WINDOWS = import.meta.dirname
const REPO = join(WINDOWS, '../..')
const RELEASE = join(REPO, 'release')
const OUTPUT = join(RELEASE, 'windows-server')
const PROGRAM = join(OUTPUT, 'program')
const SYSTEM = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32')

const ROOT_FILES = ['Kur.cmd', 'Durum.cmd', 'Ayarlar.cmd', 'Yonetici.cmd', 'Kaldir.cmd', 'Oku.txt']
const PROGRAM_FILES = [
    ...['install', 'status', 'settings', 'admin', 'uninstall', 'common'].map(name => `${name}.ps1`),
    'supervise.mjs',
    'limited-log.mjs'
]
const TOOLS = ['connection', 'setup', 'migrate', 'backup', 'restore', 'describe-settings']
const VCRUNTIME = ['vcruntime140.dll', 'vcruntime140_1.dll', 'msvcp140.dll']
const POSTGRES_PROGRAMS = ['postgres', 'initdb', 'pg_ctl', 'pg_dump', 'pg_restore', 'psql']
const POSTGRES_PARTS = [
    ...POSTGRES_PROGRAMS.map(name => `bin/${name}.exe`),
    'lib/dict_snowball.dll',
    'lib/plpgsql.dll',
    'share/extension/plpgsql--1.0.sql',
    'share/extension/plpgsql.control',
    'share/information_schema.sql',
    'share/pg_hba.conf.sample',
    'share/pg_ident.conf.sample',
    'share/postgres.bki',
    'share/postgresql.conf.sample',
    'share/snowball_create.sql',
    'share/sql_features.txt',
    'share/system_constraints.sql',
    'share/system_functions.sql',
    'share/system_views.sql',
    'share/timezone/UTC',
    'share/timezonesets/Default',
    'share/tsearch_data/english.stop'
]
const USAGE = 'Usage: pnpm package:server https://ping.example.com --postgres <folder> --vcruntime <folder>'

export function isPublicOrigin(value) {
    return URL.canParse(value) && new URL(value).origin === value && value.startsWith('https://')
}

export function isSupportedNode(version) {
    const [major, minor] = version.split('.').map(Number)

    return major >= 26 || (major === 24 && minor >= 15)
}

export function readOptions(args) {
    const [publicOrigin, firstName, firstValue, secondName, secondValue] = args
    const { '--postgres': postgres, '--vcruntime': vcruntime } = {
        [firstName]: firstValue,
        [secondName]: secondValue
    }

    return args.length === 5 && isPublicOrigin(publicOrigin) && postgres && vcruntime
        ? { publicOrigin, postgres, vcruntime }
        : null
}

export function packageVersion(date, commit, isDirty) {
    return `${date.toISOString().slice(0, 10).replaceAll('-', '.')}-${commit}${isDirty ? '-dirty' : ''}`
}

const listFiles = folder => readdirSync(folder, { recursive: true })
    .filter(name => statSync(join(folder, name)).isFile())

export function packageList(folder) {
    return listFiles(folder)
        .map(name => `${statSync(join(folder, name)).size} ${name.replaceAll('/', '\\')}\n`)
        .join('')
}

export function findLinks(folder, parent = '') {
    return readdirSync(join(folder, parent), { withFileTypes: true }).flatMap((entry) => {
        const path = join(parent, entry.name)

        if (entry.isSymbolicLink()) return [path]

        return entry.isDirectory() ? findLinks(folder, path) : []
    })
}

export function findLongPaths(folder, limit = 150) {
    return readdirSync(folder, { recursive: true }).filter(name => name.length > limit)
}

export function findEnvFiles(folder) {
    return listFiles(folder).filter(path => basename(path).startsWith('.env'))
}

export function removeSourceMaps(server) {
    const entry = join(server, 'index.mjs')

    for (const name of listFiles(server)) {
        if (name.endsWith('.map')) rmSync(join(server, name))
    }

    writeFileSync(entry, readFileSync(entry, 'utf8').replace(/\n\/\/# sourceMappingURL=\S+\s*$/, '\n'))
}

export function isWantedPostgresFile(path) {
    const [folder, ...rest] = path.split('/')
    const name = rest.at(-1) ?? ''

    if (folder === 'bin') {
        return POSTGRES_PROGRAMS.includes(name.replace(/\.exe$/, ''))
            || (name.endsWith('.dll') && !/^(wx|libecpg|libpgtypes|testplug)/.test(name))
    }

    if (/pl(perl|python|tcl)/.test(name)) return false
    if (folder === 'lib') return rest.length === 1 && name.endsWith('.dll')

    return folder === 'share' && !['locale', 'doc', 'man'].includes(rest[0])
}

export function findMissingPostgresParts(folder) {
    return POSTGRES_PARTS.filter(name => !existsSync(join(folder, name)))
}

function checkMigration(name, sql) {
    const statements = sql
        .replace(/--.*|\/\*[\s\S]*?\*\/|\$(\w*)\$[\s\S]*?\$\1\$|'(?:[^']|'')*'|"[^"]*"/g, ' ')
        .split(';')
        .map(statement => statement.trim())

    if (statements.some(text => /^(BEGIN|COMMIT|END|ROLLBACK|ABORT|START\s+TRANSACTION)\b|\bCONCURRENTLY\b/i.test(text))) {
        throw new Error(`The migration ${name} cannot run inside one transaction`)
    }
}

export function copyMigrations(from, to) {
    for (const entry of readdirSync(from, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue

        const source = join(from, entry.name, 'migration.sql')

        if (!existsSync(source)) throw new Error(`${source} is missing`)

        const sql = readFileSync(source, 'utf8').replaceAll('\r\n', '\n')

        checkMigration(entry.name, sql)
        mkdirSync(join(to, entry.name), { recursive: true })
        writeFileSync(join(to, entry.name, 'migration.sql'), sql)
    }
}

export function caddyBlock(template, publicOrigin) {
    const parts = template.split('PUBLIC_HOST')

    if (parts.length !== 2) throw new Error('caddy.txt has to contain PUBLIC_HOST exactly once')

    return parts.join(new URL(publicOrigin).host)
}

function run(command, args, options = {}) {
    const { status, stdout, error } = spawnSync(command, args, { cwd: REPO, encoding: 'utf8', ...options })

    if (error || status !== 0) {
        throw new Error(`${basename(command)} ${args.join(' ')} failed (${error?.code ?? status})`)
    }

    return stdout?.trim()
}

function copy(from, to) {
    if (!existsSync(from)) throw new Error(`${from} is missing`)

    cpSync(from, to, { recursive: true, dereference: true })
}

function readPostgresVersion(postgres) {
    const version = run(join(postgres, 'bin/postgres.exe'), ['--version']).match(/\(PostgreSQL\) (18\.\d+)/)?.[1]

    if (!version) throw new Error('The folder of --postgres does not contain PostgreSQL 18')

    return version
}

function checkMachine({ postgres, vcruntime }) {
    if (process.platform !== 'win32' || process.arch !== 'x64') {
        throw new Error('The Windows Server package is built on Windows x64')
    }

    if (!isSupportedNode(process.versions.node)) {
        throw new Error(`Node.js ${process.versions.node} is not supported, see README.md`)
    }

    const missing = findMissingPostgresParts(postgres)

    if (missing.length > 0) {
        throw new Error(`The PostgreSQL folder ${postgres} is incomplete, missing: ${missing.join(', ')}`)
    }

    for (const path of VCRUNTIME.map(name => join(vcruntime, name))) {
        if (!existsSync(path)) throw new Error(`${path} is missing`)
    }
}

export function findLicenses(folder) {
    const isLicense = name => /licen[sc]e|copyright/i.test(name)
    const licenses = [
        ...readdirSync(folder, { withFileTypes: true })
            .filter(entry => entry.isFile() && isLicense(entry.name))
            .map(entry => entry.name),
        ...(existsSync(join(folder, 'doc')) ? readdirSync(join(folder, 'doc'), { recursive: true }) : [])
            .filter(name => basename(name) === 'legalnotice.html')
            .map(name => join('doc', name))
    ]
    const isPostgresLicense = (name) => {
        const text = readFileSync(join(folder, name), 'utf8').replace(/\s+/g, ' ')

        return text.includes('PostgreSQL') && text.includes('Regents of the University of California')
    }

    if (!licenses.some(isPostgresLicense)) throw new Error(`The license of PostgreSQL is missing in ${folder}`)

    return licenses
}

function copyPostgres(from, to) {
    for (const folder of ['bin', 'lib', 'share']) {
        for (const name of listFiles(join(from, folder))) {
            const path = join(folder, name)

            if (isWantedPostgresFile(path.replaceAll('\\', '/'))) copy(join(from, path), join(to, path))
        }
    }

    for (const name of findLicenses(from)) copy(join(from, name), join(to, 'licenses', name.replaceAll('\\', '-')))
}

function copyNodeLicense() {
    const license = join(dirname(process.execPath), 'LICENSE')

    if (existsSync(license)) copy(license, join(PROGRAM, 'node-LICENSE.txt'))
    else console.log(`The license of Node.js is not in the package, because ${license} is missing`)
}

function copyFiles({ publicOrigin, postgres, vcruntime }) {
    const app = join(PROGRAM, 'app')
    const tools = join(app, 'server/tools')
    const prebuilds = join(app, 'server/node_modules/argon2/prebuilds')

    for (const name of ROOT_FILES) copy(join(WINDOWS, name), join(OUTPUT, name))
    for (const name of PROGRAM_FILES) copy(join(WINDOWS, 'program', name), join(PROGRAM, name))

    writeFileSync(
        join(OUTPUT, 'caddy.txt'),
        caddyBlock(readFileSync(join(WINDOWS, 'caddy.txt'), 'utf8'), publicOrigin)
    )
    copy(process.execPath, join(PROGRAM, 'node.exe'))
    copyNodeLicense()
    copy(join(REPO, '.output'), app)
    removeSourceMaps(join(app, 'server'))

    for (const name of TOOLS) copy(join(WINDOWS, `program/tools/${name}.mjs`), join(tools, `${name}.mjs`))

    copy(join(REPO, 'scripts/grant-admin.mjs'), join(tools, 'grant-admin.mjs'))
    copyMigrations(join(REPO, 'prisma/migrations'), join(PROGRAM, 'migrations'))
    copyPostgres(postgres, join(PROGRAM, 'postgres'))

    for (const name of VCRUNTIME) copy(join(vcruntime, name), join(PROGRAM, 'postgres/bin', name))

    for (const name of readdirSync(prebuilds)) {
        if (name !== 'win32-x64') rmSync(join(prebuilds, name), { recursive: true })
    }
}

function checkPackage() {
    const unwanted = [
        ...findLinks(OUTPUT).map(path => `${path} is a link`),
        ...findLongPaths(OUTPUT).map(path => `${path} is too long`),
        ...findEnvFiles(OUTPUT).map(path => `${path} must not be in the package`)
    ]

    if (unwanted.length > 0) throw new Error(unwanted.join('\n'))

    for (const name of ['postgres', 'initdb']) {
        run(join(PROGRAM, `postgres/bin/${name}.exe`), ['--version'], {
            env: { SystemRoot: process.env.SystemRoot, PATH: SYSTEM }
        })
    }
}

function build(options) {
    checkMachine(options)

    const postgresVersion = readPostgresVersion(options.postgres)
    const now = new Date()
    const version = packageVersion(
        now,
        run('git', ['rev-parse', '--short=7', 'HEAD']),
        run('git', ['status', '--porcelain']) !== ''
    )
    const zip = join(RELEASE, `VaxenPing-${version}.zip`)
    const settings = {
        version,
        builtAt: now.toISOString(),
        publicOrigin: options.publicOrigin,
        port: 4100,
        databasePort: 5440,
        postgresVersion
    }

    run('pnpm build', [], { shell: true, stdio: 'inherit' })
    rmSync(OUTPUT, { recursive: true, force: true })
    rmSync(zip, { force: true })
    mkdirSync(PROGRAM, { recursive: true })
    copyFiles(options)
    checkPackage()
    writeFileSync(join(PROGRAM, 'settings.json'), `${JSON.stringify(settings, null, 2)}\n`)
    writeFileSync(join(PROGRAM, 'dosyalar.txt'), packageList(OUTPUT))
    run(join(SYSTEM, 'tar.exe'), ['-a', '-c', '-f', zip, '-C', OUTPUT, ...readdirSync(OUTPUT)])

    console.log(`Version  ${version}`)
    console.log(`Folder   ${OUTPUT}`)
    console.log(`Zip      ${zip}`)
    console.log(`SHA-256  ${createHash('sha256').update(readFileSync(zip)).digest('hex')}`)
}

if (import.meta.main) {
    try {
        const options = readOptions(process.argv.slice(2))

        if (!options) throw new Error(USAGE)

        build({ ...options, postgres: resolve(options.postgres), vcruntime: resolve(options.vcruntime) })
    } catch (error) {
        console.error(error.message)
        process.exitCode = 1
    }
}
