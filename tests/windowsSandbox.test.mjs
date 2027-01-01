import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { preparePackages, readResult, sandboxConfiguration } from '../deploy/windows/sandbox/run.mjs'

function makeFolder(t) {
    const folder = mkdtempSync(join(tmpdir(), 'vaxenping sandbox & (1)-'))
    t.after(() => rmSync(folder, { recursive: true, force: true }))
    return folder
}

const packageList = folder => `${readdirSync(folder, { recursive: true }).join('\n')}\n`

test('the three packages differ only in what the scenario needs', (t) => {
    const folder = makeFolder(t)
    const source = join(folder, 'package')
    const files = {
        'Kur.cmd': 'x',
        'program/settings.json': '{"version":"1.0","port":4100}',
        'program/dosyalar.txt': 'old',
        'program/app/server/index.mjs': 'good',
        'program/migrations/20260101000000_init/migration.sql': 'SELECT 1;'
    }

    for (const [name, text] of Object.entries(files)) {
        mkdirSync(dirname(join(source, name)), { recursive: true })
        writeFileSync(join(source, name), text)
    }

    const target = join(folder, 'sandbox')
    mkdirSync(join(target, 'paket1/left-over'), { recursive: true })
    preparePackages(source, target, packageList)

    const read = (number, name) => readFileSync(join(target, `paket${number}`, name), 'utf8')
    const settings = [1, 2, 3].map(number => JSON.parse(read(number, 'program/settings.json')))
    const migrations = [1, 2, 3].map(number => readdirSync(join(target, `paket${number}/program/migrations`)))

    assert.deepEqual(settings.map(({ version }) => version), ['1.0', '1.0-paket2', '1.0-paket3'])
    assert.ok(settings.every(({ port }) => port === 4100))
    assert.deepEqual(migrations.map(names => names.length), [1, 2, 3])
    assert.deepEqual(migrations[2].slice(0, 2), migrations[1])
    assert.match(read(2, `program/migrations/${migrations[1][1]}/migration.sql`), /CREATE TABLE "SandboxProbe"/)
    assert.match(read(3, `program/migrations/${migrations[2][2]}/migration.sql`), /DELETE FROM "User"/)
    assert.equal(read(2, 'program/app/server/index.mjs'), 'good')
    assert.match(read(3, 'program/app/server/index.mjs'), /process\.exit\(1\)/)

    for (const number of [1, 2, 3]) {
        const list = read(number, 'program/dosyalar.txt')
        assert.doesNotMatch(list, /old|dosyalar|left-over/)
        assert.match(list, /settings\.json/)
    }
})

test('the sandbox has no network and can write only the results', () => {
    const text = sandboxConfiguration('C:\\a & b\\sandbox', 'C:\\a & b\\sonuc')

    assert.match(text, /<Networking>Disable<\/Networking>/)
    assert.match(text, /<HostFolder>C:\\a &amp; b\\sandbox<\/HostFolder>\s*<SandboxFolder>[^<]+<\/SandboxFolder>\s*<ReadOnly>true<\/ReadOnly>/)
    assert.match(text, /<HostFolder>C:\\a &amp; b\\sonuc<\/HostFolder>\s*<SandboxFolder>[^<]+<\/SandboxFolder>\s*<ReadOnly>false<\/ReadOnly>/)
    assert.match(text, /<Command>powershell\.exe .*scenario\.ps1.*<\/Command>/)
})

test('the code for Smart App Control is only in the sandbox folder', () => {
    const windows = join(import.meta.dirname, '../deploy/windows')
    const names = readdirSync(windows, { recursive: true })
        .filter(name => /\.(ps1|cmd|mjs|txt)$/.test(name) && /VerifiedAndReputable|CiTool/i.test(readFileSync(join(windows, name), 'utf8')))

    assert.deepEqual(names, [join('sandbox', 'app-control.ps1')])
    assert.doesNotMatch(readFileSync(join(windows, 'build.mjs'), 'utf8'), /sandbox|app-control/i)
})

test('Smart App Control is turned off only in Windows Sandbox', { skip: process.platform !== 'win32' && 'needs Windows' }, (t) => {
    const file = join(makeFolder(t), 'test.ps1')
    const script = join(import.meta.dirname, '../deploy/windows/sandbox/app-control.ps1')

    writeFileSync(file, `\uFEFF
$ErrorActionPreference = 'Stop'
$tree = [Management.Automation.Language.Parser]::ParseFile($env:SCRIPT, [ref]$null, [ref]$null)
$functions = $tree.FindAll({ $args[0] -is [Management.Automation.Language.FunctionDefinitionAst] }, $false)
"only functions: $($functions.Count -eq $tree.EndBlock.Statements.Count)"
foreach ($function in $functions) { . ([scriptblock]::Create($function.Extent.Text)) }
function Set-ItemProperty { $script:changes++ }
function Update-AppControl { $script:changes++ }
foreach ($name in 'Set-ItemProperty', 'Update-AppControl') {
  if ((Get-Command $name).CommandType -ne 'Function') { throw "The real $name can be reached" }
}
function Show-Answer {
  $script:changes = 0
  try { Disable-SmartAppControl; $answer = 'done' } catch { $answer = "$_" }
  "$answer $script:changes"
}
Show-Answer
function Get-SandboxPlace { $script:place }
foreach ($place in @('WDAGUtilityAccount', 'C:\\Sinama', $true), @('someone', 'C:\\Sinama', $true), @('WDAGUtilityAccount', 'C:\\x', $true), @('WDAGUtilityAccount', 'C:\\Sinama', $false)) {
  $script:place = [pscustomobject]@{ User = $place[0]; Script = $place[1]; HasFolders = $place[2] }
  Show-Answer
}
`)

    const { status, stdout, stderr } = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file], {
        encoding: 'utf8', windowsHide: true, env: { ...process.env, SCRIPT: script }
    })
    const refusal = 'This script runs only in Windows Sandbox 0'

    assert.equal(status, 0, stderr)
    assert.deepEqual(stdout.trim().split(/\r?\n/), ['only functions: True', refusal, 'done 2', refusal, refusal, refusal])
})

test('the result counts only when it is complete', (t) => {
    const file = join(makeFolder(t), 'sonuc.json')

    assert.equal(readResult(file), null)
    writeFileSync(file, '{"finished":tr')
    assert.equal(readResult(file), null)
    writeFileSync(file, '{"finished":false,"ok":false,"steps":[]}')
    assert.equal(readResult(file), null)
    writeFileSync(file, '\uFEFF{"finished":true,"ok":true,"steps":[]}')
    assert.deepEqual(readResult(file), { finished: true, ok: true, steps: [] })
})
