import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const RELEASE = join(import.meta.dirname, '../../../release')
const TIMEOUT_MS = 60 * 60 * 1000
const POLL_MS = 5000
const SOURCE_IN_SANDBOX = 'C:\\Sinama'
const RESULT_IN_SANDBOX = 'C:\\Sonuc'
const PROBE = ['29990101000000_sandbox_probe', 'CREATE TABLE "SandboxProbe" ("id" INTEGER NOT NULL);\n']
const DELETION = ['29990102000000_sandbox_deletion', 'DELETE FROM "User";\n']

export function preparePackages(source, target, packageList) {
    const packages = [
        { name: 'paket1', migrations: [], fails: false },
        { name: 'paket2', migrations: [PROBE], fails: false },
        { name: 'paket3', migrations: [PROBE, DELETION], fails: true }
    ]

    rmSync(target, { recursive: true, force: true })

    for (const { name, migrations, fails } of packages) {
        const folder = join(target, name)
        const program = join(folder, 'program')
        const settingsFile = join(program, 'settings.json')

        cpSync(source, folder, { recursive: true })

        if (name !== 'paket1') {
            const settings = JSON.parse(readFileSync(settingsFile, 'utf8'))
            writeFileSync(settingsFile, `${JSON.stringify({ ...settings, version: `${settings.version}-${name}` }, null, 2)}\n`)
        }

        for (const [migration, sql] of migrations) {
            mkdirSync(join(program, 'migrations', migration))
            writeFileSync(join(program, 'migrations', migration, 'migration.sql'), sql)
        }

        if (fails) writeFileSync(join(program, 'app/server/index.mjs'), 'process.exit(1)\n')

        rmSync(join(program, 'dosyalar.txt'), { force: true })
        writeFileSync(join(program, 'dosyalar.txt'), packageList(folder))
    }
}

const escapeXml = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

export function sandboxConfiguration(source, results) {
    const folder = (host, sandbox, isReadOnly) => `    <MappedFolder>
      <HostFolder>${escapeXml(host)}</HostFolder>
      <SandboxFolder>${sandbox}</SandboxFolder>
      <ReadOnly>${isReadOnly}</ReadOnly>
    </MappedFolder>`

    return `<Configuration>
  <Networking>Disable</Networking>
  <VGpu>Disable</VGpu>
  <MemoryInMB>6144</MemoryInMB>
  <MappedFolders>
${folder(source, SOURCE_IN_SANDBOX, true)}
${folder(results, RESULT_IN_SANDBOX, false)}
  </MappedFolders>
  <LogonCommand>
    <Command>powershell.exe -NoProfile -ExecutionPolicy Bypass -File ${SOURCE_IN_SANDBOX}\\scenario.ps1</Command>
  </LogonCommand>
</Configuration>
`
}

export function readResult(file) {
    try {
        const result = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
        return result.finished ? result : null
    } catch {
        return null
    }
}

function wsb(...args) {
    return spawnSync('wsb.exe', args, { encoding: 'utf8', windowsHide: true }).stdout?.match(/[0-9a-f-]{36}/g) ?? []
}

function stop(message) {
    console.error(message)
    process.exit(1)
}

if (import.meta.main) {
    const source = resolve(process.argv[2] ?? join(RELEASE, 'windows-server'))
    const work = resolve(process.argv[3] ?? RELEASE)
    const target = join(work, 'sandbox')
    const results = join(work, 'sandbox-sonuc')
    const resultFile = join(results, 'sonuc.json')
    const configuration = join(work, 'vaxenping.wsb')
    const program = join(process.env.SystemRoot ?? '', 'System32', 'WindowsSandbox.exe')

    if (!existsSync(join(source, 'program', 'dosyalar.txt'))) stop(`There is no package in ${source}`)
    if (!existsSync(program)) stop('Windows Sandbox is not installed')

    if (wsb('list').length > 0) stop('Another Windows Sandbox is open. Close it first')

    const { packageList } = await import('../build.mjs')

    preparePackages(source, target, packageList)
    for (const name of ['scenario.ps1', 'app-control.ps1']) copyFileSync(join(import.meta.dirname, name), join(target, name))
    rmSync(results, { recursive: true, force: true })
    mkdirSync(results, { recursive: true })
    writeFileSync(configuration, sandboxConfiguration(target, results))

    console.log('Windows Sandbox is starting. This takes up to an hour.')
    spawn(program, [configuration], { detached: true, stdio: 'ignore' }).unref()

    const end = Date.now() + TIMEOUT_MS
    let result = readResult(resultFile)

    let sandboxes = []

    while (!result && Date.now() < end) {
        await sleep(POLL_MS)
        if (sandboxes.length === 0) sandboxes = wsb('list')
        result = readResult(resultFile)
    }

    if (result) {
        await sleep(POLL_MS)
        for (const id of sandboxes) wsb('stop', '--id', id)
    }

    if (!result) stop(`There was no result in time. Look at ${results} and close the Sandbox window.`)

    for (const { name, ok, seconds, detail } of result.steps) {
        console.log(`${ok ? 'ok    ' : 'FAILED'} ${name} (${seconds} s)${detail ? `: ${detail}` : ''}`)
    }

    process.exitCode = result.ok && result.steps.length > 0 && result.steps.every(({ ok }) => ok) ? 0 : 1
}
