import { spawn } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const RELEASE = join(import.meta.dirname, '../../../release')
const TIMEOUT_MS = 45 * 60 * 1000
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

function stop(message) {
    console.error(message)
    process.exit(1)
}

if (import.meta.main) {
    const source = resolve(process.argv[2] ?? join(RELEASE, 'windows-server'))
    const target = join(RELEASE, 'sandbox')
    const results = join(RELEASE, 'sandbox-sonuc')
    const resultFile = join(results, 'sonuc.json')
    const configuration = join(RELEASE, 'vaxenping.wsb')
    const program = join(process.env.SystemRoot ?? '', 'System32', 'WindowsSandbox.exe')

    if (!existsSync(join(source, 'program', 'dosyalar.txt'))) stop(`There is no package in ${source}`)
    if (!existsSync(program)) stop('Windows Sandbox is not installed')

    const { packageList } = await import('../build.mjs')

    preparePackages(source, target, packageList)
    copyFileSync(join(import.meta.dirname, 'scenario.ps1'), join(target, 'scenario.ps1'))
    rmSync(results, { recursive: true, force: true })
    mkdirSync(results)
    writeFileSync(configuration, sandboxConfiguration(target, results))

    console.log('Windows Sandbox is starting. This takes up to 45 minutes.')
    spawn(program, [configuration], { detached: true, stdio: 'ignore' }).unref()

    const end = Date.now() + TIMEOUT_MS
    let result = readResult(resultFile)

    while (!result && Date.now() < end) {
        await sleep(POLL_MS)
        result = readResult(resultFile)
    }

    if (!result) stop(`There was no result in time. Look at ${results} and close the Sandbox window.`)

    for (const { name, ok, seconds, detail } of result.steps) {
        console.log(`${ok ? 'ok    ' : 'FAILED'} ${name} (${seconds} s)${detail ? `: ${detail}` : ''}`)
    }

    process.exitCode = result.ok && result.steps.length > 0 && result.steps.every(({ ok }) => ok) ? 0 : 1
}
