import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import {
    copyFileSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    realpathSync,
    rmSync,
    symlinkSync,
    utimesSync,
    writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, test } from 'node:test'

const WINDOWS = join(import.meta.dirname, '../deploy/windows')
const SCRIPTS = join(WINDOWS, 'program')
const COMMANDS = { 'Durum.cmd': 'status.ps1', 'Ayarlar.cmd': 'settings.ps1', 'Yonetici.cmd': 'admin.ps1', 'Kaldir.cmd': 'uninstall.ps1' }
const SKIP = process.platform !== 'win32' && 'needs Windows'

const LOAD = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$PSModuleAutoLoadingPreference = 'None'
Import-Module Microsoft.PowerShell.Management, Microsoft.PowerShell.Utility, Microsoft.PowerShell.Security
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
function Read-Functions($file) {
  $tree = [Management.Automation.Language.Parser]::ParseFile((Join-Path $env:SCRIPTS $file), [ref]$null, [ref]$null)
  $tree.FindAll({ $args[0] -is [Management.Automation.Language.FunctionDefinitionAst] }, $false) | ForEach-Object { $_.Extent.Text }
}
$common = [IO.File]::ReadAllText((Join-Path $env:SCRIPTS 'common.ps1'))
. ([scriptblock]::Create($common.Replace("'C:\\VaxenPing'", '$env:TEST_ROOT')))
foreach ($file in 'install.ps1', 'uninstall.ps1', 'status.ps1', 'settings.ps1', 'admin.ps1') {
  if (Test-Path -LiteralPath (Join-Path $env:SCRIPTS $file)) {
    foreach ($text in Read-Functions $file) { . ([scriptblock]::Create($text)) }
  }
}
if ($root -ne $env:TEST_ROOT) { throw 'The test would use the real folder' }
$source = Join-Path (Split-Path $root) 'paket'
$real = @{}
foreach ($name in 'Register-Tasks', 'Stop-Tasks', 'Remove-Tasks', 'Test-Task', 'Start-Server', 'Start-AsAdministrator', 'Get-OwnProcess', 'Get-DatabaseProcess', 'Stop-NextProgram', 'Get-Listener', 'Read-LocalHealth', 'Wait-Healthy', 'Invoke-Tool', 'Invoke-Program', 'Invoke-Icacls', 'Get-DatabaseService', 'Test-DatabaseService', 'Register-Database', 'Start-Database', 'Stop-Database', 'Remove-Database', 'Initialize-Folders', 'Initialize-Database', 'Protect-Program', 'Set-SettingsAccess', 'Write-DatabaseConfig') {
  $real[$name] = (Get-Item "function:$name").ScriptBlock
  Set-Item "function:$name" ([scriptblock]::Create("throw 'STUB $name'"))
}
foreach ($name in 'Register-ScheduledTask', 'Start-ScheduledTask', 'Stop-ScheduledTask', 'Disable-ScheduledTask', 'Unregister-ScheduledTask') {
  if (Get-Command $name -ErrorAction SilentlyContinue) { throw "$name can be reached" }
}
foreach ($name in 'Start-Service', 'Stop-Service', 'Set-Service', 'Stop-Process', 'Start-Process') {
  Set-Item "function:$name" ([scriptblock]::Create("throw 'STUB $name'"))
}
`

const SIMULATE = `
function Write-Host {}
$packages = @{}
function Read-Settings($folder) {
  $text = [IO.File]::ReadAllText((Join-Path $folder 'settings.json'))
  if (-not $packages[$text]) { $packages[$text] = ConvertFrom-Json $text }
  $packages[$text]
}
function Reset-World {
  $script:steps = 0
  $script:cut = 0
  $script:calls = New-Object Collections.ArrayList
  $script:wrong = New-Object Collections.ArrayList
  $script:trigger = 'missing'
  $script:service = $false
  $script:isDatabaseUp = $false
  $script:isAppUp = $false
  $script:visits = 0
  $script:db = @{ applied = 0; rows = @(); password = '' }
  $script:copies = @{}
  $script:restored = @{}
  foreach ($folder in $root, $source) { & $realRemove $folder }
  New-Item -ItemType Directory $root | Out-Null
}
function Step([string]$name) {
  $script:steps++
  if ($script:cut -and $script:steps -ge $script:cut) { throw 'cut off' }
  if ($name) { $script:calls.Add($name) | Out-Null }
}
function Note-Wrong([string]$text) { $script:wrong.Add($text) | Out-Null }
function Read-Password($file) { if ([IO.File]::ReadAllText($file) -match '://\\w+:([0-9a-f]{64})@') { $Matches[1] } }
function Start-App {
  $own = Read-Settings $program
  if ($script:db.applied -ne $own.migrations) { Note-Wrong "$($own.version) started on data of $($script:db.applied)" }
  if (-not $script:isDatabaseUp) { Note-Wrong 'started without a database' }
  $script:isAppUp = $true
}
function Restart-Machine {
  $script:isAppUp = $false
  $canRun = Test-Path -LiteralPath (Join-Path $program 'settings.json')
  $script:isDatabaseUp = $script:service -and $canRun
  if ($canRun -and $script:trigger -in 'full', 'startup') {
    Start-App
    $script:visits++
    $script:db.rows += 'visit'
  }
}
function Register-Tasks([switch]$OnlyAtStartup, [switch]$ByHand) {
  $kind = if ($ByHand) { 'none' } elseif ($OnlyAtStartup) { 'startup' } else { 'full' }
  Step "register $kind"
  $script:trigger = $kind
  Step
}
function Test-Task { $script:trigger -eq 'full' }
function Stop-Tasks { Step 'stop app'; $script:isAppUp = $false; Step }
function Remove-Tasks { Step 'remove tasks'; $script:isAppUp = $false; $script:trigger = 'missing'; Step }
function Start-Server {
  Step 'start app'
  if ($script:trigger -eq 'missing') { throw 'no task' }
  Start-App
  Step
}
function Read-LocalHealth { Step; if ($script:isAppUp -and (Read-Settings $program).behaviour -ne 'bad') { @{ status = 'ok' } } }
function Wait-Healthy($settings) { Step 'health'; $script:isAppUp -and (Read-Settings $program).behaviour -ne 'bad' }
function Stop-NextProgram {}
function Initialize-Folders { New-Item -ItemType Directory -Force $data, $backups, $logs | Out-Null; Step }
function Set-SettingsAccess {}
function Protect-Program($folder) { Step "protect $(Split-Path $folder -Leaf)" }
function Write-DatabaseConfig { Step; if ($script:isDatabaseUp) { Note-Wrong 'configured a running database' } }
function Register-Database { if (-not $script:service) { Step 'register database'; $script:service = $true; Step } }
function Start-Database {
  Step
  if (-not (Test-Path -LiteralPath $program)) { throw 'no program for the database' }
  if (-not $script:isDatabaseUp) { $script:calls.Add('start database') | Out-Null }
  $script:isDatabaseUp = $true
  Step
}
function Stop-Database { Step 'stop database'; $script:isDatabaseUp = $false; Step }
function Remove-Database { Step 'remove database'; $script:isDatabaseUp = $false; $script:service = $false; Step }
function Initialize-Database {
  if (Test-Path -LiteralPath $databaseData) { return }
  Step
  Save-File $adminFile 'admin'
  $script:db = @{ applied = 0; rows = @(); password = '' }
  New-Item -ItemType Directory $databaseData | Out-Null
  Step
}
$realMove = \${function:Move-Folder}
function Move-Folder($from, $to) {
  Step
  if ($from -ne $next -and ($script:isDatabaseUp -or $script:isAppUp)) { throw 'in use' }
  & $realMove $from $to
  $script:calls.Add("move $(Split-Path $from -Leaf) $(Split-Path $to -Leaf)") | Out-Null
  Step
}
$realRemove = \${function:Remove-Folder}
function Remove-Folder($path) { Step; & $realRemove $path; Step }
$realSave = \${function:Save-File}
function Save-File($path, $text) { Step; & $realSave $path $text; Step }
function Invoke-Tool([string]$folder, [string]$name, [string[]]$arguments, [switch]$Admin) {
  Step
  if (-not $script:isDatabaseUp) { throw 'no database' }
  $package = Read-Settings $folder
  if ($name -eq 'setup.mjs') {
    if (-not $Admin) { throw 'no admin' }
    $script:calls.Add('setup') | Out-Null
    $script:db.password = Read-Password $settingsFile
    Step
    return
  }
  if ($script:db.password -ne (Read-Password $settingsFile)) { throw 'wrong password' }
  if ($name -eq 'migrate.mjs') {
    if ($arguments[0] -ne (Join-Path $folder 'migrations')) { throw 'wrong migrations' }
    $pending = $package.migrations - $script:db.applied
    if ($pending -lt 0) { throw 'The database has the migration m, which this version does not know' }
    if ($arguments -contains '--pending') { $script:calls.Add('pending') | Out-Null; return "$pending" }
    $script:calls.Add('migrate') | Out-Null
    if ($script:isAppUp) { Note-Wrong 'migrated under a running app' }
    while ($script:db.applied -lt $package.migrations) {
      if ($package.behaviour -eq 'broken' -and $script:db.applied -eq 2) { throw 'migration failed' }
      $script:db.applied++
      $script:db.rows += "m$($script:db.applied)"
      Step
    }
    return
  }
  if ($script:isAppUp) { Note-Wrong "$name under a running app" }
  if ($name -eq 'backup.mjs') {
    $script:calls.Add('backup') | Out-Null
    $file = Join-Path $arguments[1] "guncelleme-$([Guid]::NewGuid()).dump"
    [IO.File]::WriteAllText($file, 'dump')
    $script:copies[$file] = @{ applied = $script:db.applied; rows = @($script:db.rows) }
    Step
    return $file
  }
  if ($name -eq 'restore.mjs') {
    $script:calls.Add('restore') | Out-Null
    $copy = $script:copies[$arguments[0]]
    $script:db.applied = $copy.applied
    $script:db.rows = @($copy.rows)
    $script:restored[$arguments[0]] = 1 + $script:restored[$arguments[0]]
    Step
    return
  }
  throw "unknown tool $name"
}
function New-Package([string]$version, [int]$migrations, [string]$behaviour = 'good') {
  & $realRemove $source
  New-Item -ItemType Directory (Join-Path $source 'program') | Out-Null
  [IO.File]::WriteAllText((Join-Path $source 'program\\settings.json'), ('{"version":"' + $version + '","port":4100,"databasePort":5440,"migrations":' + $migrations + ',"behaviour":"' + $behaviour + '"}'))
  foreach ($name in 'Durum.cmd', 'Ayarlar.cmd', 'Yonetici.cmd', 'Kaldir.cmd') { [IO.File]::WriteAllText((Join-Path $source $name), '') }
}
function Install { Install-Package (Read-Settings (Join-Path $source 'program')) }
function Install-Old {
  New-Package old 1
  Install
  $script:db.rows += 'user'
  $script:steps = 0
  $script:calls.Clear()
}
function Show-World {
  $version = if (Test-Path -LiteralPath (Join-Path $program 'settings.json')) { (Read-Settings $program).version } else { 'nothing' }
  $isMarked = Test-Path -LiteralPath $healthyMark
  $seen = @($script:db.rows | Where-Object { $_ -eq 'visit' }).Count
  $rest = @($script:db.rows | Where-Object { $_ -ne 'visit' } | Sort-Object) -join ','
  $most = (@(0) + @($script:restored.Values) | Measure-Object -Maximum).Maximum
  $isNoted = Test-Path -LiteralPath (Join-Path $previous $startedName)
  "$version marked=$isMarked app=$($script:isAppUp) tasks=$($script:trigger) rows=$rest lost=$($script:visits - $seen) twice=$($most -gt 1) noted=$isNoted wrong=$(@($script:wrong | Sort-Object -Unique) -join ';')"
}
function Try-Install { try { Install; 'done' } catch { "$_" } }
Reset-World
`

function makeFolder(t) {
    const folder = realpathSync.native(mkdtempSync(join(tmpdir(), 'vaxenping [ığş] & (1)-')))
    t.after(() => rmSync(folder, { recursive: true, force: true, maxRetries: 10 }))
    const root = join(folder, 'VaxenPing')
    mkdirSync(join(root, 'veri'), { recursive: true })
    return { folder, root }
}

function run(file, args, options = {}) {
    return new Promise((resolve) => {
        const child = execFile(file, args, {
            encoding: 'utf8',
            windowsHide: true,
            maxBuffer: 1 << 26,
            ...options
        }, (error, stdout, stderr) => {
            resolve({ status: child.exitCode, output: stdout.trim(), stderr })
        })
        child.stdin.on('error', () => {})
        child.stdin.end('\r\n')
    })
}

function powershell({ folder, root }, script, env = {}) {
    const file = join(folder, 'test.ps1')
    writeFileSync(file, `\uFEFF${LOAD}\ntry {\n${script}\n} catch { "$_"; exit 3 }`)
    return run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file], {
        env: { ...process.env, SCRIPTS, TEST_ROOT: root, ...env }
    })
}

const lines = output => output.split(/\r?\n/)

async function succeed(place, script, env) {
    const { status, output, stderr } = await powershell(place, script, env)
    assert.equal(status, 0, output + stderr)
    return lines(output)
}

function put(path, text) {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, text)
}

function textFiles() {
    return readdirSync(WINDOWS, { recursive: true })
        .filter(name => /\.(ps1|cmd|txt)$/.test(name) && !name.includes('node_modules'))
}

const textOf = name => readFileSync(join(WINDOWS, name), 'utf8')

describe('the text of the Windows files', { skip: SKIP }, () => {
    test('has the encoding that Windows needs', () => {
        const names = textFiles()

        for (const name of ['Oku.txt', 'caddy.txt', 'Kur.cmd', ...Object.keys(COMMANDS)]) assert.ok(names.includes(name), name)

        for (const name of names) {
            const text = textOf(name)

            if (name.endsWith('.ps1') || name === 'Oku.txt') assert.equal(text[0], '\uFEFF', name)
            if (name.endsWith('.cmd')) {
                assert.match(text, /^[\x00-\x7F]*$/, name)
                assert.match(text, /^([^\r\n]*\r\n)+$/, name)
                assert.doesNotMatch(text, /^\s*(@?rem\b|::)/im, name)
            }
            assert.doesNotMatch(text, /[0-9a-f]{64}/i, name)
        }

        assert.match(textOf('Oku.txt'), /^([^\r\n]*\r\n)+$/)
        assert.equal(textOf('caddy.txt').split('PUBLIC_HOST').length, 2)
        assert.doesNotMatch(textOf('caddy.txt'), /#/)
    })

    test('has scripts without parse errors and without comments', async (t) => {
        const place = makeFolder(t)
        const names = textFiles().filter(name => name.endsWith('.ps1'))
        const expected = ['common', 'install', 'status', 'settings', 'admin', 'uninstall'].map(name => `program\\${name}.ps1`)

        for (const name of expected) assert.ok(names.includes(name), name)

        const output = await succeed(place, names.map(name => `
            $tokens = $null
            $errors = $null
            [Management.Automation.Language.Parser]::ParseFile('${join(WINDOWS, name)}', [ref]$tokens, [ref]$errors) | Out-Null
            "$($errors.Count) $(@($tokens | Where-Object Kind -eq 'Comment').Count)"`).join('\n'))

        assert.deepEqual(output, names.map(() => '0 0'))
    })
})

describe('the functions of the Windows scripts', { skip: SKIP, concurrency: 6 }, () => {
    test('notice a package that was not copied completely', async (t) => {
        const place = makeFolder(t)
        const paket = join(place.folder, 'paket')
        const files = { 'Durum.cmd': 'a', 'program\\app\\ı [1].mjs': 'bc', 'program\\node.exe': 'def' }

        for (const [name, text] of Object.entries(files)) put(join(paket, name), text)

        const check = async () => (await succeed(place, 'Test-Package $source'))[0]

        assert.equal(await check(), 'False')
        writeFileSync(join(paket, 'program/dosyalar.txt'), Object.entries(files).map(([name, text]) => `${text.length} ${name}\n`).join(''))
        assert.equal(await check(), 'True')
        writeFileSync(join(paket, 'program/node.exe'), 'de')
        assert.equal(await check(), 'False')
        writeFileSync(join(paket, 'program/node.exe'), 'def')
        rmSync(join(paket, 'program/app/ı [1].mjs'))
        assert.equal(await check(), 'False')
    })

    test('run a tool with our settings, whatever the machine has', async (t) => {
        const place = makeFolder(t)
        const program = join(place.root, 'program')
        mkdirSync(program)
        copyFileSync(process.execPath, join(program, 'node.exe'))
        writeFileSync(join(place.root, 'veri/ayarlar.env'), '# x\nDATABASE_URL=ours\nSMTP_URL=\n')
        writeFileSync(join(place.root, 'veri/yonetici.env'), '# x\nDATABASE_ADMIN_URL=admin\n')
        put(join(program, 'app/server/tools/show.mjs'), `
            const { DATABASE_URL, DATABASE_ADMIN_URL, PGHOST, NODE_OPTIONS, SMTP_URL, ALLOWED_OWN_HOSTS } = process.env
            console.log(JSON.stringify({ DATABASE_URL, DATABASE_ADMIN_URL, PGHOST, NODE_OPTIONS, SMTP_URL, ALLOWED_OWN_HOSTS }))
            console.log(JSON.stringify(process.argv.slice(2)))`)
        put(join(program, 'app/server/tools/loud.mjs'), `
            process.stderr.write('e'.repeat(200000))
            process.stdout.write(('o'.repeat(999) + '\\n').repeat(200))`)
        put(join(program, 'app/server/tools/fail.mjs'), `
            console.log('before')
            console.error('The reason ığ')
            process.exitCode = 1`)

        const output = await succeed(place, `
            Set-Item function:Invoke-Program $real['Invoke-Program']
            Set-Item function:Invoke-Tool $real['Invoke-Tool']
            Invoke-Tool $program show.mjs @('a b', 'Şükrü "x" ığ', 'C:\\son\\', '', '--pending') -Admin
            Invoke-Tool $program show.mjs
            $loud = @(Invoke-Tool $program loud.mjs)
            "$($loud.Count) $($loud[199].Length)"
            try { Invoke-Tool $program fail.mjs } catch { "caught $_" }`, {
            DATABASE_URL: 'outer', DATABASE_ADMIN_URL: 'outer', PGHOST: 'outer', NODE_OPTIONS: '--no-warnings', SMTP_URL: 'outer',
            ALLOWED_OWN_HOSTS: 'outer.example'
        })

        assert.deepEqual(JSON.parse(output[0]), { DATABASE_URL: 'ours', DATABASE_ADMIN_URL: 'admin', SMTP_URL: '' })
        assert.deepEqual(JSON.parse(output[1]), ['a b', 'Şükrü "x" ığ', 'C:\\son\\', '', '--pending'])
        assert.deepEqual(JSON.parse(output[2]), { DATABASE_URL: 'ours', SMTP_URL: '' })
        assert.deepEqual(JSON.parse(output[3]), [])
        assert.deepEqual(output.slice(4), ['200 999', 'caught The reason ığ'])
    })

    test('take the number of pending migrations only from a number', async (t) => {
        const output = await succeed(makeFolder(t), `
            foreach ($answer in '0', '12', '', 'x') {
                Set-Item function:Invoke-Tool ([scriptblock]::Create("'$answer'"))
                try { Get-PendingCount $program } catch { 'refused' }
            }`)
        assert.deepEqual(output, ['0', '12', 'refused', 'refused'])
    })

    test('write the settings once, without a BOM', async (t) => {
        const place = makeFolder(t)
        const file = join(place.root, 'veri/ayarlar.env')
        const write = () => succeed(place, `
            function Set-SettingsAccess {}
            Initialize-Settings ([pscustomobject]@{ databasePort = 5440 })`)

        await write()
        const bytes = readFileSync(file)
        const text = bytes.toString('utf8')
        assert.equal(bytes[0], '#'.charCodeAt(0))
        assert.deepEqual([...text.matchAll(/^([A-Z_]+)=/gm)].map(match => match[1]), [
            'DATABASE_URL', 'SMTP_URL', 'MAIL_FROM', 'BLOCKED_TARGET_IPS', 'ALLOWED_OWN_HOSTS',
            'NUXT_PUBLIC_REGISTRATION_ENABLED'
        ])
        assert.match(text, /^DATABASE_URL=postgresql:\/\/vaxenping:[0-9a-f]{64}@127\.0\.0\.1:5440\/vaxenping$/m)
        assert.match(text, /^NUXT_PUBLIC_REGISTRATION_ENABLED=true$/m)

        await write()
        assert.deepEqual(readFileSync(file), bytes)

        const own = Buffer.from('\uFEFF# ş\r\nDATABASE_URL="postgresql://x"\r\nSMTP_URL=\r\n')
        writeFileSync(file, own)
        await write()
        assert.deepEqual(readFileSync(file), own)
    })

    test('give settings without a database address a new one and keep the rest', async (t) => {
        const place = makeFolder(t)
        const file = join(place.root, 'veri/ayarlar.env')
        writeFileSync(file, '\uFEFF# benim\r\nDATABASE_URL=\r\nSMTP_URL=smtp://ş\r\n')
        await succeed(place, `
            function Set-SettingsAccess {}
            Initialize-Settings ([pscustomobject]@{ databasePort = 5440 })`)
        const text = readFileSync(file, 'utf8')
        assert.equal(text[0], '#')
        assert.equal(text.match(/^DATABASE_URL=/gm).length, 1)
        assert.match(text, /^DATABASE_URL=postgresql:\/\/vaxenping:[0-9a-f]{64}@/m)
        assert.match(text, /^SMTP_URL=smtp:\/\/ş\r?$/m)
        assert.match(text, /^# benim\r?$/m)
    })

    test('write the configuration of the database with exactly one include', async (t) => {
        const place = makeFolder(t)
        const folder = join(place.root, 'veri/postgres')
        put(join(folder, 'postgresql.conf'), "port = 5432\ninclude 'vaxenping.conf'\n# include = 'x'\ninclude = 'vaxenping.conf'\nwork_mem = 4MB\n")
        const write = () => succeed(place, `
            & $real['Write-DatabaseConfig'] ([pscustomobject]@{ databasePort = 5440 })`)

        await write()
        const first = readFileSync(join(folder, 'postgresql.conf'), 'utf8')
        await write()
        assert.equal(readFileSync(join(folder, 'postgresql.conf'), 'utf8'), first)
        assert.equal(first, "port = 5432\n# include = 'x'\nwork_mem = 4MB\ninclude 'vaxenping.conf'\n")
        assert.equal(readFileSync(join(folder, 'vaxenping.conf'), 'latin1'), [
            "listen_addresses = '127.0.0.1'",
            'port = 5440',
            "password_encryption = 'scram-sha-256'",
            "shared_buffers = '128MB'",
            'max_connections = 40',
            'logging_collector = on',
            "log_directory = 'log'",
            "log_filename = 'postgresql-%a.log'",
            "log_rotation_age = '1d'",
            'log_rotation_size = 0',
            'log_truncate_on_rotation = on',
            ''
        ].join('\n'))
        assert.deepEqual(readdirSync(folder).sort(), ['postgresql.conf', 'vaxenping.conf'])
    })

    for (const fails of [false, true]) {
        test(`create the database folder ${fails ? 'not at all when initdb fails' : 'complete or not at all'}`, async (t) => {
            const place = makeFolder(t)
            put(join(place.root, 'veri/postgres-yeni/old'), 'left over')
            put(join(place.root, 'veri/parola.tmp'), 'left over')
            const { status, output } = await powershell(place, `
                function Grant-ServiceAccess { "grant $args" }
                function Set-SettingsAccess {}
                function Invoke-Icacls { "icacls $args" }
                function Invoke-Program($file, $arguments) {
                    $bytes = [IO.File]::ReadAllBytes($passwordFile)
                    Write-Host "initdb $(Split-Path $file -Leaf) $($bytes.Count) $([Text.Encoding]::ASCII.GetString($bytes) -cmatch '^[0-9a-f]{64}$') $($arguments -join ' ')"
                    [IO.File]::WriteAllText((Join-Path $databaseData-yeni 'PG_VERSION'), '18')
                    [pscustomobject]@{ ExitCode = ${Number(fails)}; Output = ''; Error = 'reason' }
                }
                & $real['Initialize-Database'] ([pscustomobject]@{ databasePort = 5440 })`)
            const calls = lines(output).map(line => line.replaceAll(place.root, 'ROOT'))
            const initdb = calls.findIndex(line => line.startsWith('initdb'))
            const readPassword = calls.findIndex(line => /parola\.tmp .*:R/.test(line))
            assert.ok(readPassword >= 0, output)
            const user = calls[readPassword].match(/\*(S-1-[\d-]+):R/)[1]
            const after = calls.slice(initdb).join('\n')

            assert.equal(status, fails ? 3 : 0, output)
            assert.ok(readPassword < initdb)
            assert.ok(calls.slice(0, initdb).includes('grant ROOT\\veri\\postgres-yeni Modify'))
            assert.match(calls[initdb], /^initdb initdb\.exe 64 True /)
            assert.match(calls[initdb], /-U postgres --pwfile=ROOT\\veri\\parola\.tmp --auth-local=scram-sha-256 --auth-host=scram-sha-256 --encoding=UTF8 --locale=C --locale-provider=builtin --builtin-locale=C\.UTF-8/)
            assert.ok(after.includes(`icacls ROOT\\program\\postgres /remove:g *${user}`))
            assert.ok(after.includes(`icacls ROOT\\veri\\postgres-yeni /remove:g *${user}`))
            assert.equal(existsSync(join(place.root, 'veri/parola.tmp')), false)
            assert.equal(existsSync(join(place.root, 'veri/postgres')), !fails)
            assert.equal(existsSync(join(place.root, 'veri/postgres/old')), false)
            if (!fails) assert.match(after, /postgres-yeni \/setowner \*S-1-5-32-544 \/T/)

            const admin = readFileSync(join(place.root, 'veri/yonetici.env'))
            assert.equal(admin[0], '#'.charCodeAt(0))
            assert.match(admin.toString(), /^DATABASE_ADMIN_URL=postgresql:\/\/postgres:[0-9a-f]{64}@127\.0\.0\.1:5440\/postgres$/m)
            assert.doesNotMatch(output, /[0-9a-f]{64}/)
        })
    }

    test('touch only the database service that is ours', async (t) => {
        const place = makeFolder(t)
        const path = (program, data) => `"${program}/postgres/bin/pg_ctl.exe" runservice -N "VaxenPingDB" -D "${data}" -W`.replaceAll('\\', '/')
        const own = path(join(place.root, 'PROGRAM'), join(place.root, 'veri/postgres'))
        const cases = [own, path('C:\\Other', join(place.root, 'veri/postgres')), path(join(place.root, 'program'), 'D:\\data'), null]
        const output = await succeed(place, `
            $paths = ConvertFrom-Json '${JSON.stringify(cases)}'
            foreach ($path in $paths) {
                function Get-DatabaseService { if ($path) { [pscustomobject]@{ PathName = $path } } }
                function Get-DatabaseProcess {}
                function Invoke-Program { throw 'touched' }
                function Stop-Database {}
                $isOurs = & $real['Test-DatabaseService']
                Set-Item function:Test-DatabaseService ([scriptblock]::Create("$" + $isOurs))
                if ($isOurs) { "$isOurs" } else { & $real['Remove-Database']; "$isOurs" }
            }`)
        assert.deepEqual(output, ['True', 'False', 'False', 'False'])
    })

    test('see only the processes below our folder as ours', async (t) => {
        const place = makeFolder(t)
        const output = await succeed(place, `
            function Get-Process {
                foreach ($path in "$program\\node.exe", "$program\\postgres\\bin\\pg_dump.exe", "$program\\postgres\\bin\\postgres.exe", ("$program\\postgres\\bin\\pg_ctl.exe".Replace('\\', '/')), "$program-eski\\node.exe", 'C:\\VaxenDesk\\program\\node.exe', 'C:\\Program Files\\PostgreSQL\\18\\bin\\postgres.exe', $null) {
                    [pscustomobject]@{ Name = $(if ($path) { [IO.Path]::GetFileNameWithoutExtension($path) } else { 'node' }); Path = $path }
                }
            }
            (& $real['Get-OwnProcess'] | ForEach-Object Name) -join ','
            (& $real['Get-DatabaseProcess'] | ForEach-Object Name) -join ','`)
        assert.deepEqual(output, ['node,pg_dump', 'postgres,pg_ctl'])
    })

    test('register the tasks that belong to each state', async (t) => {
        const place = makeFolder(t)
        const output = await succeed(place, `
            function New-ScheduledTaskPrincipal($UserId, $LogonType, $RunLevel) { $UserId }
            function New-ScheduledTaskAction($Execute, $Argument, $WorkingDirectory) { "$Execute $Argument" }
            function New-ScheduledTaskTrigger([switch]$AtStartup, [switch]$Once, [switch]$Daily, $At, $RepetitionInterval) { if ($AtStartup) { 'startup' } elseif ($Daily) { "daily $($At.ToString('HH:mm'))" } else { "every $($RepetitionInterval.TotalMinutes)" } }
            function New-ScheduledTaskSettingsSet($MultipleInstances, $ExecutionTimeLimit, [switch]$AllowStartIfOnBatteries, [switch]$DontStopIfGoingOnBatteries, [switch]$StartWhenAvailable, $Priority) { $ExecutionTimeLimit.TotalMinutes }
            function Register-ScheduledTask($TaskName, $Principal, $Action, $Trigger, $Settings, $Description, [switch]$Force) { "$TaskName|$Principal|$(@($Trigger) -join '+')|$Settings|$Action" | Write-Host }
            function Unregister-ScheduledTask($TaskName, $Confirm) { "remove $TaskName" | Write-Host }
            function Disable-ScheduledTask {}
            function Stop-ScheduledTask {}
            function Test-Task { $true }
            & $real['Register-Tasks']
            '-'
            & $real['Register-Tasks'] -OnlyAtStartup
            '-'
            & $real['Register-Tasks'] -ByHand`)
        const [full, startup, byHand] = output.join('\n').split('\n-\n').map(part => part.split('\n'))

        assert.match(full[0], /^VaxenPing Sunucu\|S-1-5-20\|startup\+every 5\|0\|.*node\.exe ".*supervise\.mjs"$/)
        assert.match(full[1], /^VaxenPing Yedek\|S-1-5-20\|daily 04:15\|30\|.*program\\node\.exe .*backup\.mjs.* \"gece\"/)
        assert.match(full[2], /^VaxenPing Veritabani\|S-1-5-18\|every 5\|1\|.*\\System32\\sc\.exe start VaxenPingDB$/i)
        assert.match(startup[0], /^VaxenPing Sunucu\|S-1-5-20\|startup\|/)
        assert.match(byHand[0], /^VaxenPing Sunucu\|S-1-5-20\|\|/)
        for (const part of [startup, byHand]) assert.deepEqual(part.slice(1), ['remove VaxenPing Yedek', 'remove VaxenPing Veritabani'])
    })

    test('let the nightly task use our database and write the log', async (t) => {
        const place = makeFolder(t)
        const program = join(place.root, 'program')
        const tools = join(program, 'app/server/tools')
        writeFileSync(join(place.root, 'veri/ayarlar.env'), '# x\nDATABASE_URL=ours\n')
        put(join(program, 'app/package.json'), '{"type":"module"}')
        put(join(program, 'app/server/node_modules/pg/index.js'), 'module.exports = {}')
        put(join(program, 'app/server/node_modules/pg/package.json'), '{"type":"commonjs"}')
        mkdirSync(tools)
        copyFileSync(join(SCRIPTS, 'tools/connection.mjs'), join(tools, 'connection.mjs'))
        writeFileSync(join(tools, 'backup.mjs'), `
            import { readSettings } from './connection.mjs'
            console.log(JSON.stringify([readSettings().DATABASE_URL, process.env.PGHOST ?? null, ...process.argv.slice(2)]))`)
        const [argument] = await succeed(place, 'Get-NightlyArgument')
        const node = join(program, 'node.exe')
        copyFileSync(process.execPath, node)
        const { status, output, stderr } = await run('cmd.exe', ['/d', '/s', '/c', `""${node}" ${argument}"`], {
            env: { ...process.env, DATABASE_URL: 'outer', PGHOST: 'outer' },
            windowsVerbatimArguments: true
        })

        assert.equal(status, 0, output + stderr)
        assert.deepEqual(JSON.parse(output), [
            'ours', null, 'gece', join(place.root, 'veri\\yedek'), join(program, 'postgres\\bin'), join(place.root, 'log\\yedek.log')
        ])
    })

    test('trust only a folder that belongs to Windows or the administrators', async (t) => {
        assert.deepEqual(await succeed(makeFolder(t), 'Test-TrustedOwner $env:ProgramData; Test-TrustedOwner $root'), ['True', 'False'])
    })

    test('give a program folder its rights with the database in one call, and never through a link', async (t) => {
        const place = makeFolder(t)
        mkdirSync(join(place.root, 'program-yeni/postgres'), { recursive: true })
        const script = `
            function Grant-ServiceAccess { "grant $args" }
            function Invoke-Icacls { "$args" }
            try { & $real['Protect-Program'] $next } catch { "$_" }`
        const output = await succeed(place, script)
        const next = join(place.root, 'program-yeni')
        assert.deepEqual(output, [
            `${next} /setowner *S-1-5-32-544 /T`,
            `${next} /reset /T`,
            `grant ${join(next, 'postgres')} ReadAndExecute`
        ])

        symlinkSync(join(place.root, 'veri'), join(next, 'link'), 'junction')
        const refused = await succeed(place, script)
        assert.equal(refused.length, 1)
        assert.match(refused[0], /başka bir yere yönlendiriyor/)
    })

    test('give the database its rights before its service exists', async (t) => {
        const place = makeFolder(t)
        const sid = 'S-1-5-80-1111111111-222222222-3333333333-4044444444-555555555'
        put(join(place.root, 'program/postgres/bin/x.exe'), '')
        const output = await succeed(place, `
            function Get-ServiceSid { '${sid}' }
            Grant-ServiceAccess (Join-Path $program 'postgres') 'ReadAndExecute'
            Grant-ServiceAccess (Join-Path $program 'postgres') 'ReadAndExecute'
            foreach ($name in 'postgres', 'postgres\\bin\\x.exe') {
                $rules = @((Get-Acl -LiteralPath (Join-Path $program $name)).GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]) | Where-Object { $_.IdentityReference.Value -eq '${sid}' })
                "$($rules.Count) $($rules[0].FileSystemRights) $($rules[0].IsInherited)"
            }`)
        assert.deepEqual(output, ['1 ReadAndExecute, Synchronize False', '1 ReadAndExecute, Synchronize True'])
    })

    test('give each folder exactly its rights', async (t) => {
        const place = makeFolder(t)
        put(join(place.root, 'program/settings.json'), '{}')
        put(join(place.root, 'veri/ayarlar.env'), '')
        put(join(place.root, 'veri/yonetici.env'), '')
        put(join(place.root, 'Durum.cmd'), '')
        const output = await succeed(place, `
            $user = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
            function Invoke-Icacls {
                if ($args -contains '/setowner') { return }
                & $real['Invoke-Icacls'] @args
                if ($args -contains '/inheritance:r') { & $real['Invoke-Icacls'] $args[0] /grant "*\${user}:(OI)(CI)F" }
            }
            & $real['Initialize-Folders']
            & $real['Set-SettingsAccess']
            foreach ($name in '', 'Durum.cmd', 'program', 'program\\settings.json', 'veri', 'veri\\yonetici.env', 'veri\\ayarlar.env', 'veri\\yedek', 'log') {
                $rules = (Get-Acl -LiteralPath (Join-Path $root $name)).GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])
                $own = $rules | Where-Object { $_.IdentityReference.Value -ne $user } | Group-Object { $_.IdentityReference.Value } | Sort-Object Name | ForEach-Object {
                    $rights = ($_.Group | ForEach-Object { $_.FileSystemRights }) -join ','
                    "$($_.Name.Replace('S-1-5-', ''))=$(if ($rights -match 'FullControl') { 'F' } elseif ($rights -match 'Modify') { 'M' } elseif ($rights -match 'ReadAndExecute') { 'RX' } else { 'R' })"
                }
                "\${name}: $($own -join ' ')"
            }`)
        assert.deepEqual(output, [
            ': 18=F 20=RX 32-544=F 32-545=RX',
            'Durum.cmd: 18=F 20=RX 32-544=F 32-545=RX',
            'program: 18=F 20=RX 32-544=F',
            'program\\settings.json: 18=F 20=RX 32-544=F',
            'veri: 18=F 32-544=F',
            'veri\\yonetici.env: 18=F 32-544=F',
            'veri\\ayarlar.env: 18=F 20=R 32-544=F',
            'veri\\yedek: 18=F 20=M 32-544=F',
            'log: 18=F 20=M 32-544=F'
        ])
    })

    test('do not change rights of a redirected data folder', async (t) => {
        const place = makeFolder(t)
        mkdirSync(join(place.folder, 'elsewhere'))
        symlinkSync(join(place.folder, 'elsewhere'), join(place.root, 'veri/yedek'), 'junction')
        const { status, output } = await powershell(place, `
            function Invoke-Icacls { "touched $args" }
            & $real['Initialize-Folders']`)
        assert.equal(status, 3)
        assert.match(output, /başka bir yere yönlendiriyor/)
        assert.doesNotMatch(output, /touched/)
    })

    test('refuse before the first change, with one sentence for each reason', async (t) => {
        const place = makeFolder(t)
        const output = await succeed(place, `
            New-Item -ItemType Directory (Join-Path $source 'program') | Out-Null
            $settings = [pscustomobject]@{ port = 4100; databasePort = 5440; postgresVersion = '18.4' }
            function Reset-Checks {
                Remove-Folder $data
                New-Item -ItemType Directory $data | Out-Null
                function script:Get-FreeSpace { 5GB }
                function script:Get-Listener {}
                function script:Get-OwnProcess {}
                function script:Get-DatabaseProcess {}
                function script:Get-DatabaseService {}
                function script:Test-DatabaseService { $false }
                function script:Get-Process {}
            }
            function Add-Data($version) {
                New-Item -ItemType Directory $databaseData | Out-Null
                [IO.File]::WriteAllText((Join-Path $databaseData 'PG_VERSION'), $version)
            }
            function Show-Answer { try { Assert-Ready $settings; 'ready' } catch { "$_" } }
            Reset-Checks; Show-Answer
            Reset-Checks; function Get-FreeSpace { 2GB }; Show-Answer
            foreach ($number in 4100, 5440) {
                Reset-Checks
                function Get-Listener($port) { if ($port -eq $number) { [pscustomobject]@{ LocalAddress = '127.0.0.1'; OwningProcess = 7 } } }
                Show-Answer
                function Get-OwnProcess { [pscustomobject]@{ Id = 7 } }
                function Get-DatabaseProcess { [pscustomobject]@{ Id = 7 } }
                Show-Answer
            }
            Reset-Checks; Add-Data "17\`n"; [IO.File]::WriteAllText($adminFile, 'x'); Show-Answer
            Reset-Checks; Add-Data "18\`n"; Show-Answer
            [IO.File]::WriteAllText($adminFile, 'x'); Show-Answer
            Reset-Checks; function Get-DatabaseService { @{} }; Show-Answer
            $source = $root; try { Assert-Source } catch { "$_" }`)
        const expected = [
            /^ready$/, /3 GB/, /4100 numaralı/, /^ready$/, /5440 numaralı/, /^ready$/,
            /PostgreSQL 17/, /yonetici\.env/, /^ready$/, /VaxenPingDB/, /içinden değil/
        ]
        assert.equal(output.length, expected.length, output.join('\n'))
        for (const [index, pattern] of expected.entries()) {
            assert.match(output[index], pattern)
            if (output[index] !== 'ready') assert.match(output[index], /[Hh]içbir şey değiştirilmedi/)
        }
    })

    test('keep the old version beside a healthy new one, step by step', async (t) => {
        const place = makeFolder(t)
        const output = await succeed(place, `${SIMULATE}
            Install-Old
            New-Package new 3
            Install
            $script:calls -join ', '
            Show-World
            (Read-Settings $previous).version
            [IO.File]::ReadAllText($healthyMark)`)
        assert.equal(output[0], [
            'setup', 'protect program-yeni', 'setup', 'pending', 'register startup', 'stop app', 'backup', 'register none', 'stop database',
            'move program program-eski', 'move program-yeni program', 'start database', 'setup', 'pending', 'migrate',
            'start app', 'health', 'register full'
        ].slice(1).join(', '))
        assert.equal(output[1], 'new marked=True app=True tasks=full rows=m1,m2,m3,user lost=0 twice=False noted=False wrong=')
        assert.equal(output[2], 'old')
        assert.match(output[3], /paket$/)
        for (const name of Object.keys(COMMANDS)) assert.ok(existsSync(join(place.root, name)), name)
    })

    test('keep the start at boot during an update without a migration', async (t) => {
        const [calls] = await succeed(makeFolder(t), `${SIMULATE}
            Install-Old
            New-Package new 1
            Install
            $script:calls -join ', '`)
        assert.doesNotMatch(calls, /register none/)
        assert.match(calls, /register startup.*start app, health, register full$/)
    })

    test('return to the old version, and restore only after a migration was started', async (t) => {
        const output = await succeed(makeFolder(t), `${SIMULATE}
            foreach ($package in @('bad', 1), @('bad', 3), @('broken', 3)) {
                Reset-World
                Install-Old
                New-Package new $package[1] $package[0]
                (Try-Install) -replace '(?s)Ayrıntılar.*'
                $script:calls -contains 'restore'
                Show-World
            }`)
        const old = 'old marked=True app=True tasks=full rows=m1,user lost=0 twice=False noted=False wrong='
        const message = 'Güncelleme yapılamadı. Eski sürüm yeniden çalışıyor, kayıtlar duruyor. '
        assert.deepEqual(output, [message, 'False', old, message, 'True', old, message, 'True', old])
    })

    test('refuse an older package while the server runs on', async (t) => {
        const output = await succeed(makeFolder(t), `${SIMULATE}
            Install-Old
            New-Package older 0
            Try-Install
            $script:calls -join ', '
            Show-World
            $script:isAppUp = $false
            $script:trigger = 'startup'
            $script:calls.Clear()
            Try-Install | Out-Null
            Show-World`)
        const old = 'old marked=True app=True tasks=full rows=m1,user lost=0 twice=False noted=False wrong='
        assert.match(output[0], /daha eski bir paket/)
        assert.match(output[1], /Teknik bilgi/)
        assert.equal(output[2], 'protect program-yeni, setup')
        assert.equal(output[3], old)
        assert.equal(output[4], old)
    })

    test('undo a half-finished newer update before an older package is judged', async (t) => {
        const output = await succeed(makeFolder(t), `${SIMULATE}
            Install-Old
            New-Package new 3 bad
            $script:cut = 1000
            function Wait-Healthy { $script:cut = 1; Step }
            try { Install } catch {}
            $script:cut = 0
            function Wait-Healthy { (Read-Settings $program).behaviour -ne 'bad' }
            New-Package old 1
            Try-Install
            Show-World`)
        assert.deepEqual(output, ['done', 'old marked=True app=True tasks=full rows=m1,user lost=0 twice=False noted=False wrong='])
    })

    test('do not accept a new program without its migration, even if it says ok', async (t) => {
        const output = await succeed(makeFolder(t), `${SIMULATE}
            Install-Old
            New-Package new 3
            $tool = \${function:Invoke-Tool}
            function Invoke-Tool($folder, $name, $arguments, [switch]$Admin) {
                if ($name -eq 'migrate.mjs' -and $arguments -notcontains '--pending') { $script:cut = 1 }
                & $tool $folder $name $arguments -Admin:$Admin
            }
            try { Install } catch {}
            $script:cut = 0
            Set-Item function:Invoke-Tool $tool
            function Wait-Healthy { $true }
            Complete-LastUpdate
            Show-World`)
        assert.deepEqual(output, ['old marked=True app=True tasks=full rows=m1,user lost=0 twice=False noted=False wrong='])
    })

    test('never restore once the new version is marked as healthy', async (t) => {
        const output = await succeed(makeFolder(t), `${SIMULATE}
            Install-Old
            New-Package new 3
            Install
            [IO.File]::WriteAllText((Join-Path $previous $startedName), '2')
            $script:db.rows += 'later'
            $script:calls.Clear()
            New-Package next 3
            Install
            $script:calls -contains 'restore'
            Show-World`)
        assert.deepEqual(output, ['False', 'next marked=True app=True tasks=full rows=later,m1,m2,m3,user lost=0 twice=False noted=False wrong='])
    })

    const SECOND_CUTS = process.env.ALL_CUTS
        ? '1..($length + 40) | Where-Object { ($_ + $first) % 2 -eq 0 }'
        : '1 + ($first * 17) % ($length + 20)'

    const CUTS = `
        function Cut-Off($at) {
            $script:steps = 0
            $script:cut = $at
            Try-Install | Out-Null
            $script:cut = 0
            if ($restarts) { Restart-Machine }
        }
        function Repeat-After($first, $second) {
            Reset-World
            Prepare
            New-Package new $target $behaviour
            Cut-Off $first
            if ($second) { Cut-Off $second }
            Try-Install | Out-Null
            "$(Show-World)|cut $first $second"
        }
        Reset-World
        Prepare
        New-Package new $target $behaviour
        $script:steps = 0
        Try-Install | Out-Null
        $length = $script:steps
        foreach ($first in 1..$length) {
            Repeat-After $first 0
            foreach ($second in ${SECOND_CUTS}) { Repeat-After $first $second }
        }`

    function assertSame(output, expected, least) {
        assert.ok(output.length > least, `${output.length}`)
        assert.deepEqual(output.filter(line => line.split('|')[0] !== expected), [])
    }

    for (const [behaviour, target, result] of [
        ['good', 1, 'new marked=True app=True tasks=full rows=m1,user lost=0'],
        ['good', 3, 'new marked=True app=True tasks=full rows=m1,m2,m3,user lost=0'],
        ['bad', 1, 'old marked=True app=True tasks=full rows=m1,user lost=0'],
        ['bad', 3, 'old marked=True app=True tasks=full rows=m1,user lost=0'],
        ['broken', 3, 'old marked=True app=True tasks=full rows=m1,user lost=0']
    ]) {
        for (const restarts of [false, true]) {
            test(`recover an update to a ${behaviour} version with ${target - 1} migrations, cut off twice${restarts ? ' by a restart' : ''}`, async (t) => {
                const output = await succeed(makeFolder(t), `${SIMULATE}
                    function Prepare { Install-Old }
                    $behaviour = '${behaviour}'
                    $target = ${target}
                    $restarts = $${restarts}
                    ${CUTS}`)
                assertSame(output, `${result} twice=False noted=False wrong=`, 60)
            })
        }
    }


    for (const [name, prepare, rows] of [
        ['an empty machine', '', 'm1,m2,m3'],
        ['data that was kept', 'Install-Old; Remove-Installation', 'm1,m2,m3,user'],
        ['data without ayarlar.env', 'Install-Old; Remove-Installation; [IO.File]::Delete($settingsFile)', 'm1,m2,m3,user']
    ]) {
        for (const behaviour of ['good', 'bad']) {
            test(`repeat a first ${behaviour} installation on ${name}, cut off twice`, async (t) => {
                const output = await succeed(makeFolder(t), `${SIMULATE}
                    function Prepare { ${prepare} }
                    $behaviour = '${behaviour}'
                    $target = 3
                    $restarts = $true
                    ${CUTS}`)
                const expected = behaviour === 'good'
                    ? `new marked=True app=True tasks=full rows=${rows} lost=0 twice=False noted=False wrong=`
                    : `nothing marked=False app=False tasks=missing rows=${rows} lost=0 twice=False noted=False wrong=`
                assertSame(output, expected, 40)
            })
        }
    }

    test('install over a removal that was cut off anywhere', async (t) => {
        const output = await succeed(makeFolder(t), `${SIMULATE}
            foreach ($isUnfinished in $false, $true) {
                for ($at = 1; ; $at++) {
                    Reset-World
                    Install-Old
                    New-Package new 3
                    if ($isUnfinished) { $script:cut = 30 }
                    Try-Install | Out-Null
                    $script:steps = 0
                    $script:cut = $at
                    try { Remove-Installation } catch {}
                    $isCut = $script:steps -ge $at
                    $script:cut = 0
                    Try-Install
                    Show-World
                    if (-not $isCut) { break }
                }
            }`)
        assert.ok(output.length > 40, `${output.length}`)
        assert.deepEqual([...new Set(output)], ['done', 'new marked=True app=True tasks=full rows=m1,m2,m3,user lost=0 twice=False noted=False wrong='])
    })

    test('back up kept data before a first installation migrates it', async (t) => {
        const output = await succeed(makeFolder(t), `${SIMULATE}
            New-Package new 3
            Install
            $script:calls -contains 'backup'
            Reset-World
            Install-Old
            Remove-Installation
            $script:calls.Clear()
            New-Package new 3
            Install
            $script:calls -join ', '`)
        assert.equal(output[0], 'False')
        assert.match(output[1], /setup, pending, backup, migrate/)
    })

    test('remove a failed first installation, keep the data and use it again', async (t) => {
        const place = makeFolder(t)
        const output = await succeed(place, `${SIMULATE}
            New-Package new 3 bad
            (Try-Install) -replace ' Ayrıntılar.*'
            $script:service
            (Get-ChildItem -LiteralPath $root -Force | ForEach-Object Name) -join ','
            $before = [IO.File]::ReadAllText($settingsFile)
            New-Package new 3
            Try-Install
            $before -ceq [IO.File]::ReadAllText($settingsFile)`)
        assert.match(output[0], /^Kurulum geri alındı\./)
        assert.deepEqual(output.slice(1), ['False', 'log,veri', 'done', 'True'])
    })

    test('name the backup when the way back fails', async (t) => {
        const output = await succeed(makeFolder(t), `${SIMULATE}
            Install-Old
            New-Package new 3 bad
            $tool = \${function:Invoke-Tool}
            function Invoke-Tool($folder, $name, $arguments, [switch]$Admin) {
                if ($name -eq 'restore.mjs') { throw 'disk is full' }
                & $tool $folder $name $arguments -Admin:$Admin
            }
            Try-Install
            $script:trigger
            Set-Item function:Invoke-Tool $tool
            New-Package new 3
            Try-Install
            Show-World`)
        const message = output.slice(0, -3).join('\n')
        assert.match(message, /Eski sürüme dönülemedi/)
        assert.match(message, /yedek\\guncelleme-.*\.dump/)
        assert.match(message, /Kur\.cmd/)
        assert.deepEqual(output.slice(-3), ['none', 'done', 'new marked=True app=True tasks=full rows=m1,m2,m3,user lost=0 twice=False noted=False wrong='])
    })

    test('stop the database by force only after a minute, the process that starts the others first', async (t) => {
        const output = await succeed(makeFolder(t), `
            $script:now = Get-Date
            function Get-Date { $script:now }
            function Start-Sleep { $script:now = $script:now.AddSeconds(5) }
            function Test-DatabaseService { $true }
            $script:left = 2
            function Get-Service { $it = [pscustomobject]@{ Status = 'Running' }; $it | Add-Member ScriptMethod Stop { Write-Host 'stop service' }; $it | Add-Member ScriptMethod WaitForStatus { Write-Host "wait $($args[0])" }; $it }
            function Get-DatabaseProcess { if ($script:left) { foreach ($name in 'child', 'postgres', 'pg_ctl') { [pscustomobject]@{ Name = $name; StartTime = $(if ($name -eq 'child') { 2 } else { 1 }) } } } }
            function Stop-Process {
                [CmdletBinding()]
                param([Parameter(ValueFromPipeline)]$item, [switch]$Force)
                process { Write-Host "kill $($item.Name) $([int]($script:now - $script:start).TotalSeconds)"; if ($item.Name -eq 'pg_ctl') { $script:left = 0 } }
            }
            $script:start = $script:now
            & $real['Stop-Database']`)
        assert.equal(output[0], 'stop service')
        assert.match(output[1], /^kill postgres (6\d)$/)
        assert.match(output[2], /^kill child (6\d)$/)
        assert.equal(output.at(-1), 'wait Stopped')
        assert.ok(output.findIndex(line => /^kill pg_ctl (7|8)\d$/.test(line)) > 2, output.join('\n'))
    })

    test('end every process that is left when others end by themselves, the oldest first', async (t) => {
        const output = await succeed(makeFolder(t), `
            $script:now = Get-Date
            function Get-Date { $script:now }
            function Start-Sleep { $script:now = $script:now.AddSeconds(61) }
            function Test-DatabaseService { $false }
            function New-Fake($name, $start) { [pscustomobject]@{ Name = $name } | Add-Member ScriptProperty StartTime $start -PassThru }
            $ended = New-Fake 'ended' { throw 'Process has exited, so the requested information is not available.' }
            $unreadable = New-Fake 'unreadable' { throw 'Access is denied' }
            $later = New-Fake 'later' { [datetime]'2026-01-02' }
            $earlier = New-Fake 'earlier' { [datetime]'2026-01-01' }
            $script:left = @($ended, $unreadable, $later, $earlier)
            function Get-DatabaseProcess { $script:left }
            function Stop-Process {
                [CmdletBinding()]
                param([Parameter(ValueFromPipeline)]$item, [switch]$Force)
                process {
                    $script:left = @($script:left | Where-Object { $_.Name -ne $item.Name })
                    if ($item.Name -eq 'ended') { Write-Error 'Cannot find a process' }
                    Write-Host $item.Name
                }
            }
            & $real['Stop-Database']`)
        assert.deepEqual(output.slice(0, 2), ['earlier', 'later'])
        assert.deepEqual(output.slice(2).sort(), ['ended', 'unreadable'])
    })

    test('go on when a process, a task or the service is gone after it was seen', async (t) => {
        const output = await succeed(makeFolder(t), `
            function Get-Process {
                $script:reads = 0
                [pscustomobject]@{ Name = 'node' } | Add-Member ScriptProperty Path { if (++$script:reads -eq 1) { "$program\\node.exe" } } -PassThru
            }
            "processes $(@(Get-ProcessBelow $program).Count)"

            function Get-OwnProcess {}
            $script:tasks = @{}
            function Test-Task($name) { [bool]$script:tasks[$name] }
            foreach ($command in 'Stop-ScheduledTask', 'Disable-ScheduledTask', 'Unregister-ScheduledTask') {
                Set-Item "function:$command" { param($TaskName, $Confirm) if (-not $script:stays) { $script:tasks[$TaskName] = $false }; throw 'the task failed' }
            }
            function Show-Tasks([string]$name) {
                foreach ($script:stays in $false, $true) {
                    foreach ($task in $serverTask, $backupTask, $databaseTask) { $script:tasks[$task] = $true }
                    try { & $real[$name]; "$name went on" } catch { "$name $_" }
                }
            }
            Show-Tasks 'Stop-Tasks'
            Set-Item function:Stop-Tasks $real['Stop-Tasks']
            Show-Tasks 'Remove-Tasks'

            function Get-DatabaseProcess {}
            function Test-DatabaseService { $true }
            function Get-DatabaseService { $script:status }
            foreach ($after in $null, 'Stopped', 'Running') {
                $script:status = 'Running'
                function Get-Service {
                    [CmdletBinding()]
                    param($Name)
                    if (-not $script:status) { Write-Error 'Cannot find any service'; return }
                    $service = [pscustomobject]@{ Status = $script:status }
                    $service | Add-Member ScriptMethod Stop { $script:status = $after; throw 'the service failed' }
                    $service | Add-Member ScriptMethod WaitForStatus {}
                    $service
                }
                try { & $real['Stop-Database']; "service '$after' went on" } catch { "service '$after' failed" }
            }
            $script:status = $null
            & $real['Stop-Database']
            'no service went on'`)
        assert.deepEqual(output, [
            'processes 1',
            'Stop-Tasks went on', 'Stop-Tasks the task failed',
            'Remove-Tasks went on', 'Remove-Tasks the task failed',
            "service '' went on", "service 'Stopped' went on", "service 'Running' failed",
            'no service went on'
        ])
    })

    test('take a task for missing only if Windows says that it is missing', async (t) => {
        const output = await succeed(makeFolder(t), `
            function Get-ScheduledTask {
                [CmdletBinding()]
                param($TaskName)
                if ($script:answer -eq 'there') { return [pscustomobject]@{ TaskName = $TaskName } }
                Write-Error "query $script:answer" -Category $script:answer
            }
            function Show-Task { try { & $real['Test-Task'] 'x' } catch { "$_" } }
            foreach ($script:answer in 'there', 'ObjectNotFound', 'ResourceUnavailable', 'NotSpecified') { Show-Task }

            Set-Item function:Test-Task $real['Test-Task']
            foreach ($after in 'there', 'ObjectNotFound', 'ResourceUnavailable') {
                $script:answer = 'there'
                try { Update-Task 'x' { $script:answer = $after; throw 'the first failure' }; 'went on' } catch { "$_" }
            }`)
        assert.deepEqual(output, [
            'True', 'False', 'query ResourceUnavailable', 'query NotSpecified',
            'the first failure', 'went on', 'the first failure'
        ])
    })

    test('ignore a service that cannot be read only if it is gone', async (t) => {
        const output = await succeed(makeFolder(t), `
            function Get-DatabaseProcess {}
            function Test-DatabaseService { $true }
            function Get-DatabaseService { if ($script:isThere) { 'service' } }
            function Get-Service {
                [CmdletBinding()]
                param($Name)
                if (-not $script:isReadable) { Write-Error 'the query failed'; return }
                $service = [pscustomobject]@{ Status = 'Running' }
                $service | Add-Member ScriptMethod Stop { $script:isReadable = $false; throw 'the stop failed' }
                $service | Add-Member ScriptMethod WaitForStatus {}
                $service
            }
            foreach ($script:isThere in $true, $false) {
                foreach ($readable in $false, $true) {
                    $script:isReadable = $readable
                    try { & $real['Stop-Database']; 'went on' } catch { "$_" }
                }
            }`)
        assert.equal(output[0], 'the query failed')
        assert.match(output[1], /the stop failed/)
        assert.deepEqual(output.slice(2), ['went on', 'went on'])
    })

    test('delete the data only for the exact word', async (t) => {
        const output = await succeed(makeFolder(t), "foreach ($word in 'SIL', 'SİL', 'sil', '', 'EVET', 'Sil', 'SILME', ' SIL') { Test-DeleteWord $word }")
        assert.deepEqual(output, ['True', 'True', 'True', 'False', 'False', 'False', 'False', 'False'])
    })

    test('trust our folder only without links and with a trusted owner', async (t) => {
        const place = makeFolder(t)
        const script = `
            function Test-TrustedOwner($path) { (Split-Path $path -Leaf) -ne $env:UNTRUSTED }
            try { Assert-OurFolder; 'ours' } catch { "$_" }`
        const ask = async (untrusted = '') => (await succeed(place, script, { UNTRUSTED: untrusted })).join('\n')

        assert.equal(await ask('program'), 'ours')
        for (const name of ['program', 'program-eski', 'program-yeni']) mkdirSync(join(place.root, name))
        assert.equal(await ask(), 'ours')
        for (const name of ['VaxenPing', 'program', 'program-eski', 'program-yeni']) assert.match(await ask(name), /bu kurulum açmamış.*hiçbir şey değiştirilmedi/)

        for (const name of ['program', 'program-eski', 'program-yeni']) {
            rmSync(join(place.root, name), { recursive: true })
            symlinkSync(place.folder, join(place.root, name), 'junction')
            assert.match(await ask(), /yönlendiriyor.*[Hh]içbir şey değiştirilmedi/)
            rmSync(join(place.root, name), { recursive: true })
            mkdirSync(join(place.root, name))
        }

        rmSync(place.root, { recursive: true })
        assert.equal(await ask(), 'ours')
        symlinkSync(place.folder, place.root, 'junction')
        assert.match(await ask(), /yönlendiriyor/)
    })

    const MAIN = `
        function Read-Host { throw 'asked' }
        function Test-Administrator { $true }
        function Get-FreeLock { $lock = [pscustomobject]@{}; $lock | Add-Member ScriptMethod ReleaseMutex { Write-Host 'unlock' }; $lock }
        function Enter-Setup { Write-Host 'lock'; if ($env:FAILS -eq 'lock') { throw 'stopped' }; Get-FreeLock }
        foreach ($name in 'Assert-OurFolder', 'Assert-Finished', 'Assert-Source', 'Assert-Ready', 'Install-Package', 'Remove-Installation', 'Remove-Folder', 'Set-SettingsAccess', 'Stop-Tasks', 'Start-ScheduledTask', 'Grant-Admin', 'Get-InstallState') {
            Set-Item "function:$name" ([scriptblock]::Create("Write-Host '$name'; if (\`$env:FAILS -eq '$name') { throw 'stopped' }; if ('$name' -eq 'Get-InstallState') { \`$env:STATE }"))
        }
        function Read-Settings { [pscustomobject]@{ version = '1'; port = 1; builtAt = '2027-01-01T00:00:00Z'; publicOrigin = 'https://x' } }
        function Wait-Healthy { $true }
        $Quiet = $true
        $DeleteData = $true
        $Username = 'ali'
        [IO.File]::WriteAllText($settingsFile, '')
        $tree = [Management.Automation.Language.Parser]::ParseFile((Join-Path $env:SCRIPTS $env:SCRIPT), [ref]$null, [ref]$null)
        $main = @($tree.EndBlock.Statements | Where-Object { $_ -isnot [Management.Automation.Language.FunctionDefinitionAst] -and $_.Extent.Text -notmatch '^(\\. |\\$source =)' } | ForEach-Object { $_.Extent.Text }) -join "\`n"
        . ([scriptblock]::Create($main))`

    for (const [script, guards, actions] of [
        ['install.ps1', ['lock', 'Assert-OurFolder', 'Assert-Source', 'Assert-Ready'], ['Install-Package']],
        ['settings.ps1', ['lock', 'Assert-OurFolder', 'Assert-Finished'], ['Set-SettingsAccess', 'Stop-Tasks', 'Start-ScheduledTask']],
        ['admin.ps1', ['lock', 'Assert-OurFolder', 'Assert-Finished'], ['Grant-Admin']],
        ['uninstall.ps1', ['lock', 'Assert-OurFolder'], ['Remove-Installation', 'Remove-Folder']],
        ['status.ps1', ['Assert-OurFolder'], ['Get-InstallState']]
    ]) {
        test(`${script} checks everything before it acts`, async (t) => {
            const known = [...guards, ...actions, 'unlock']
            const start = async (fails) => {
                const { status, output } = await powershell(makeFolder(t), MAIN, { SCRIPT: script, FAILS: fails })
                return { status, calls: lines(output).filter(line => known.includes(line)), output }
            }
            const isLocked = guards[0] === 'lock'
            const complete = await start('')

            assert.deepEqual(complete.calls, [...guards, ...actions, ...(isLocked ? ['unlock'] : [])], complete.output)
            if (isLocked) assert.equal(complete.status, 0, complete.output)

            for (const [index, guard] of guards.entries()) {
                const { status, calls, output } = await start(guard)
                assert.equal(status, 1, output)
                assert.deepEqual(calls, [...guards.slice(0, index + 1), ...(isLocked && index > 0 ? ['unlock'] : [])])
            }
        })
    }

    for (const [state, hasData, pattern] of [
        ['unfinished', true, /yarım kalmış\. Kayıtlar duruyor\.[\s\S]*Kur\.cmd/],
        ['unfinished', false, /yarım kalmış\.\r?\n[\s\S]*Kur\.cmd/],
        ['removed', true, /^VaxenPing kurulu değil\. Kayıtlar ve ayarlar duruyor: .*veri\r?\n.*Kur\.cmd/m],
        ['missing', false, /VaxenPing bu bilgisayarda kurulu değil\.\r?\n.*Kur\.cmd/]
    ]) {
        test(`status.ps1 explains the state ${state}${hasData ? ' with data' : ''} and ends with 1`, async (t) => {
            const place = makeFolder(t)
            if (hasData) mkdirSync(join(place.root, 'veri/postgres'))
            const { status, output } = await powershell(place, MAIN, { SCRIPT: 'status.ps1', FAILS: '', STATE: state })
            assert.equal(status, 1, output)
            assert.match(output, pattern)
            assert.doesNotMatch(output, /kaldırılmış|Beklenmeyen/)
        })
    }

    for (const [server, database] of [[true, true], [false, true], [true, false]]) {
        const expected = server && database ? 0 : 1

        test(`status.ps1 ends with ${expected} when the server answers: ${server}, and the database runs: ${database}`, async (t) => {
            const { status, output } = await powershell(makeFolder(t), `
                function Get-ScheduledTask { [pscustomobject]@{ State = 'Running'; Triggers = @('startup', 'repeated') } }
                function Read-LocalHealth { if ($env:SERVER -eq 'true') { 'ok' } }
                function Test-OnlyLocal { $true }
                function Test-DatabaseService { $true }
                function Get-Service { [pscustomobject]@{ Status = $(if ($env:DATABASE -eq 'true') { 'Running' } else { 'Stopped' }) } }
                function Read-Url { throw 'no answer' }
                function Write-BackupState {}
                function Write-SettingsState {}
                ${MAIN}`, { SCRIPT: 'status.ps1', FAILS: '', STATE: 'installed', SERVER: `${server}`, DATABASE: `${database}` })
            assert.equal(status, expected, output)
            assert.match(output, server ? /Sunucu +çalışıyor/ : /Sunucu +çalışmıyor/)
            assert.match(output, database ? /Veritabanı +çalışıyor/ : /Veritabanı +çalışmıyor/)
            assert.doesNotMatch(output, /Beklenmeyen/)
        })
    }

    test('tell an unfinished installation from a removal that kept the data', async (t) => {
        const place = makeFolder(t)
        const state = async () => (await succeed(place, 'Get-InstallState'))[0]

        rmSync(join(place.root, 'veri'), { recursive: true })
        assert.equal(await state(), 'missing')
        mkdirSync(join(place.root, 'veri/postgres'), { recursive: true })
        assert.equal(await state(), 'removed')
        for (const name of ['program-eski', 'program-yeni']) {
            mkdirSync(join(place.root, name))
            assert.equal(await state(), 'unfinished', name)
            rmSync(join(place.root, name), { recursive: true })
        }
        writeFileSync(join(place.root, 'Durum.cmd'), '')
        assert.equal(await state(), 'unfinished')
        mkdirSync(join(place.root, 'program'))
        assert.equal(await state(), 'unfinished')
        writeFileSync(join(place.root, 'program/settings.json'), '{}')
        assert.equal(await state(), 'installed')
    })

    test('judge only the nightly backups, and not before the first night', async (t) => {
        const place = makeFolder(t)
        const old = new Date(Date.now() - 50 * 3_600_000)
        const mark = join(place.root, 'program/saglam.txt')
        const backups = join(place.root, 'veri/yedek')
        const show = async () => (await succeed(place, `
            function Write-Result($name, $text, $isGood) { "$isGood $text" }
            Write-BackupState`))[0]

        mkdirSync(backups)
        put(mark, '')
        assert.match(await show(), /^True henüz yok/)
        writeFileSync(join(backups, 'guncelleme-1.dump'), '')
        assert.match(await show(), /^True henüz yok/)
        utimesSync(mark, old, old)
        assert.match(await show(), /^False henüz yok/)
        writeFileSync(join(backups, 'gece-1.dump'), '')
        assert.match(await show(), /^True \d\d\./)
        utimesSync(join(backups, 'gece-1.dump'), old, old)
        assert.match(await show(), /^False \d\d\./)
    })

    test('blame an older package only for its own answer', async (t) => {
        const output = await succeed(makeFolder(t), `${SIMULATE}
            Install-Old
            New-Package new 3
            $open = \${function:Start-Database}
            function Start-Database { throw 'port is gone' }
            (Try-Install).Split("\`n")[0]
            Show-World
            Set-Item function:Start-Database $open
            $tool = \${function:Invoke-Tool}
            function Invoke-Tool { throw 'password authentication failed for user "postgres"' }
            (Try-Install) -replace '\\n', ' '
            Show-World
            function Invoke-Tool($folder, $name, $arguments, [switch]$Admin) {
              if ($arguments -contains '--pending') { throw 'The database answered with an error (53300)' }
              & $tool $folder $name $arguments -Admin:$Admin
            }
            (Try-Install) -replace '\\n', ' '
            Show-World
            Set-Item function:Invoke-Tool $tool
            New-Package same 1
            Try-Install
            Show-World`)
        const old = 'old marked=True app=True tasks=full rows=m1,user lost=0 twice=False noted=False wrong='
        const unprepared = /^Güncelleme başlayamadı, çünkü veritabanı açılamadı veya güncellemeye hazırlanamadı\..*Kurulu sürüm.*ekran görüntüsünü gönder/
        assert.match(output[0], unprepared)
        assert.doesNotMatch(output[0], /eski bir paket/)
        assert.equal(output[1], old)
        assert.match(output[2], unprepared)
        assert.match(output[2], /Teknik bilgi: password authentication failed for user "postgres"$/)
        assert.equal(output[3], old)
        assert.match(output[4], /^Güncelleme başlayamadı.*Kurulu sürüm.*ekran görüntüsünü gönder.*Teknik bilgi: The database answered with an error \(53300\)$/)
        assert.doesNotMatch(output[4], /eski bir paket|veritabanı açılamadı/)
        assert.equal(output[5], old)
        assert.deepEqual(output.slice(6), ['done', 'same marked=True app=True tasks=full rows=m1,user lost=0 twice=False noted=False wrong='])
    })

    test('know an older package by the words of the migration tool', () => {
        const words = 'which this version does not know'

        for (const name of ['install.ps1', 'tools/migrate.mjs']) {
            assert.ok(readFileSync(join(SCRIPTS, name), 'utf8').includes(words), name)
        }
    })

    test('promise nothing that is not there when a first installation fails', async (t) => {
        const output = await succeed(makeFolder(t), `${SIMULATE}
            New-Package new 3 bad
            Try-Install
            Reset-World
            Install-Old
            Remove-Installation
            [IO.File]::WriteAllText((Join-Path $logs 'sunucu.log'), '')
            New-Package new 3 bad
            Try-Install`)
        assert.match(output[0], /^Kurulum geri alındı\..*ekran görüntüsünü gönder/)
        assert.doesNotMatch(output[0], /duruyor|sunucu\.log/)
        assert.match(output[1], /^Kurulum geri alındı\. Kayıtlar duruyor: .*veri.*ekran görüntüsünü gönder.*sunucu\.log$/)
    })

    test('refuse settings and administrators while an installation is unfinished', async (t) => {
        const place = makeFolder(t)
        const script = 'try { Assert-Finished; "ready" } catch { "$_" }'
        assert.match((await succeed(place, script))[0], /Kur\.cmd/)
        put(join(place.root, 'program/settings.json'), '{}')
        assert.match((await succeed(place, script))[0], /yarım.*Kur\.cmd/)
        put(join(place.root, 'program/saglam.txt'), '')
        assert.deepEqual(await succeed(place, script), ['ready'])
    })

    test('tell an unknown user to register first', async (t) => {
        const output = await succeed(makeFolder(t), `
            function Invoke-Tool($folder, $name, $arguments) { if ($arguments[0] -ne 'ali') { throw (New-Object InvalidOperationException $arguments[0]) } }
            Grant-Admin ' ali '
            foreach ($name in '', 'User not found', 'no database') { try { Grant-Admin $name } catch { "$_" } }`)
        assert.equal(output.length, 3)
        assert.match(output[0], /yazılmadı/)
        assert.match(output[1], /Önce internet sayfasından bu adla kayıt ol/)
        assert.equal(output[2], 'no database')
    })

    test('do not mistake the output of another tool for the number of migrations', async (t) => {
        const output = await succeed(makeFolder(t), `
            function Open-Database {}
            function Invoke-Tool($folder, $name) { if ($name -eq 'setup.mjs') { 'noise' } else { '2' } }
            @(Read-UpdateSize $null) -join '|'`)
        assert.deepEqual(output, ['2'])
    })

    test('find an address in single addresses and ranges', async (t) => {
        const cases = [
            ['203.0.113.10', ['203.0.113.10'], true],
            ['203.0.113.10', ['198.51.100.1', '203.0.113.0/24'], true],
            ['203.0.113.10', ['203.0.114.0/24'], false],
            ['203.0.113.130', ['203.0.113.0/25'], false],
            ['203.0.113.130', ['203.0.113.128/25'], true],
            ['2001:db8::1', ['2001:db8:0::/64'], true],
            ['2001:db8:1::1', ['2001:db8:0::/64'], false],
            ['203.0.113.10', ['::/0'], false],
            ['2001:db8::1', ['0.0.0.0/0'], false],
            ['203.0.113.10', ['x', '203.0.113.10/x', '203.0.113.10/99'], false],
            ['203.0.113.10', [], false]
        ]
        const output = await succeed(makeFolder(t), cases.map(([address, list]) =>
            `Test-AddressInList '${address}' @(${list.map(entry => `'${entry}'`).join(', ')})`).join('\n'))
        assert.deepEqual(output, cases.map(([, , expected]) => expected ? 'True' : 'False'))
    })

    test('hide secrets in the log they show', async (t) => {
        const output = await succeed(makeFolder(t), "Hide-Secret \"input: 'smtp://ali:p/a#r@ola@mail.example.com:587' and plain\"")
        assert.deepEqual(output, ["input: 'smtp://***@mail.example.com:587' and plain"])
    })

    test('promise a restart only when a finished installation has a repeating task', async (t) => {
        const place = makeFolder(t)
        const script = `
            foreach ($count in 1, 2) { Test-RestartsSoon ([pscustomobject]@{ State = 'Ready'; Triggers = @(1..$count) }) }
            Test-RestartsSoon ([pscustomobject]@{ State = 'Disabled'; Triggers = @(1, 2) })
            Test-RestartsSoon $null`
        put(join(place.root, 'program/saglam.txt'), '')
        assert.deepEqual(await succeed(place, script), ['False', 'True', 'False', 'False'])
        rmSync(join(place.root, 'program/saglam.txt'))
        assert.deepEqual(await succeed(place, script), ['False', 'False', 'False', 'False'])
    })

    test('lead with a plain sentence when something unexpected happens', async (t) => {
        const output = await succeed(makeFolder(t), `
            try { throw 'Düz cümle.' } catch { Write-Failure $_ 'Hiçbir şey değiştirilmedi.' }
            try { [IO.File]::Delete('C:\\') } catch { Write-Failure $_ 'Hiçbir şey değiştirilmedi.' }`)
        assert.equal(output[0], 'Düz cümle.')
        assert.match(output[1], /^Beklenmeyen bir hata oldu\. Hiçbir şey değiştirilmedi\..*ekran görüntüsünü gönder/)
        assert.match(output[2], /^Teknik bilgi: /)
    })

    test('do not run twice at the same time', async (t) => {
        const output = await succeed(makeFolder(t), `
            $other = [PowerShell]::Create().AddScript({
                $mutex = New-Object Threading.Mutex $false, 'Global\\VaxenPingKurulum'
                $mutex.WaitOne(0)
                Start-Sleep -Seconds 60
            })
            $lock = Enter-Setup
            $lock.ReleaseMutex()
            $other.BeginInvoke() | Out-Null
            Start-Sleep -Seconds 2
            try { Enter-Setup } catch { "$_" }
            [Environment]::Exit(0)`)
        assert.match(output.join('\n'), /zaten başka bir pencerede/)
    })
})

describe('the files to double click', { skip: SKIP, concurrency: 6 }, () => {
    const cmd = (name, cwd, env = {}) => run('cmd.exe', ['/d', '/c', `.\\${name}`], { cwd, env: { ...process.env, ...env } })

    for (const [name, script] of Object.entries(COMMANDS)) {
        test(`${name} lets the folder go from which it was started`, async (t) => {
            const { root } = makeFolder(t)
            mkdirSync(join(root, 'program'))
            copyFileSync(join(WINDOWS, name), join(root, name))
            writeFileSync(join(root, 'program', script), "\uFEFF[IO.Directory]::Delete((Split-Path $PSScriptRoot), $true)\r\n'gone'\r\nexit 5\r\n")
            assert.deepEqual(await cmd(name, root), { status: 5, output: 'gone', stderr: '' })
            assert.equal(existsSync(root), false)
        })

        for (const folderName of ['windows-server (2)', 'a & b', "Ali'nin klasörü", 'Yeni [1] ığüşöçİ']) {
            test(`${name} asks for the rights from the folder ${folderName}`, async (t) => {
                const { folder } = makeFolder(t)
                const target = join(folder, folderName)
                const result = join(folder, 'result.txt')
                mkdirSync(target)
                copyWithoutElevation(name, target, '& { param($ArgumentList) [IO.File]::WriteAllText($env:RESULT, $ArgumentList) }')
                assert.deepEqual(await cmd(name, target, { RESULT: result }), { status: 0, output: '', stderr: '' })
                assert.equal(readFileSync(result, 'utf8'), `-NoProfile -ExecutionPolicy Bypass -File "${join(target, 'program', script)}"`)
            })
        }

        test(`${name} says so when the rights are declined`, async (t) => {
            const { folder } = makeFolder(t)
            copyWithoutElevation(name, folder, "& { throw 'declined' }")
            const { status, output, stderr } = await cmd(name, folder)
            assert.match(output, /Yonetici izni verilmedi, hicbir sey degistirilmedi\./)
            assert.deepEqual([status, stderr], [1, ''])
        })
    }

    function copyWithoutElevation(name, target, standIn) {
        const elevation = 'Start-Process powershell.exe -Verb RunAs'
        const text = readFileSync(join(WINDOWS, name), 'utf8')
        assert.equal(text.split(elevation).length, 2)
        writeFileSync(join(target, name), text.replace(elevation, () => standIn))
    }

    for (const code of [0, 1]) {
        test(`Kur.cmd passes on the exit code ${code}`, async (t) => {
            const { folder } = makeFolder(t)
            copyFileSync(join(WINDOWS, 'Kur.cmd'), join(folder, 'Kur.cmd'))
            put(join(folder, 'program/common.ps1'), '')
            put(join(folder, 'program/install.ps1'), `exit ${code}`)
            assert.equal((await cmd('Kur.cmd', folder)).status, code)
        })
    }

    test('Kur.cmd says so when the package was not extracted', async (t) => {
        const { folder } = makeFolder(t)
        copyFileSync(join(WINDOWS, 'Kur.cmd'), join(folder, 'Kur.cmd'))
        const { status, output, stderr } = await cmd('Kur.cmd', folder)
        assert.match(output, /zip/)
        assert.deepEqual([status, stderr], [1, ''])
    })
})
