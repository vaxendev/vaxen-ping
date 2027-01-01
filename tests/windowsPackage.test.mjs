import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { parseEnv } from 'node:util'
import pg from 'pg'
import { packageList } from '../deploy/windows/build.mjs'
import { preparePackages } from '../deploy/windows/sandbox/run.mjs'

const source = process.env.TEST_WINDOWS_PACKAGE && resolve(process.env.TEST_WINDOWS_PACKAGE)
const skip = process.platform !== 'win32' ? 'needs Windows' : !source && 'TEST_WINDOWS_PACKAGE is not set'
const SHELL = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass']
const ALL_TASKS = { 'VaxenPing Sunucu': ['startup', 'repeated'], 'VaxenPing Yedek': ['daily'], 'VaxenPing Veritabani': ['repeated'] }
const MARKS = ['goc-basladi.txt', 'kayit-yedegi.txt']
const PROBE = '29990101000000_sandbox_probe'
const TIMEOUT_MINUTES = 10

const IDLE = `
function Read-Load {
    foreach ($name in 'node', 'postgres') {
        $processes = @(Get-ProcessBelow $program | Where-Object { $_.Name -eq $name })
        [pscustomobject]@{
            Name = $name
            Count = $processes.Count
            Cpu = ($processes | ForEach-Object { $_.TotalProcessorTime.TotalSeconds } | Measure-Object -Sum).Sum
            Private = ($processes | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB
            Working = ($processes | Measure-Object WorkingSet64 -Sum).Sum / 1MB
        }
    }
}
Start-Sleep -Seconds 30
$first = @(Read-Load)
Start-Sleep -Seconds 60
$second = @(Read-Load)
foreach ($index in 0, 1) {
    if (-not $second[$index].Count) { throw 'No process runs' }
    $cpu = [Math]::Round(($second[$index].Cpu - $first[$index].Cpu) / 60 * 100, 2)
    "$($second[$index].Name): $($second[$index].Count) processes, $([int]$second[$index].Private) MB private, $([int]$second[$index].Working) MB working set, $cpu % of one core"
}`

const readJson = file => JSON.parse(readFileSync(file, 'utf8'))
const removeFolder = folder => rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 })

describe('a real package with a real database', { skip }, () => {
    let work
    let packages
    let ports
    let outer
    let outerConnections = 0

    function listen() {
        return new Promise((done) => {
            const server = createServer((socket) => {
                outerConnections++
                socket.destroy()
            })

            server.listen(0, '127.0.0.1', () => done(server))
        })
    }

    async function findPorts() {
        const servers = [await listen(), await listen()]
        const found = servers.map(server => server.address().port)

        await Promise.all(servers.map(server => new Promise(done => server.close(done))))

        return found
    }

    function preparePatched(target) {
        const program = join(target, 'program')
        const common = join(program, 'common.ps1')
        const text = readFileSync(common, 'utf8').slice(1).replace('Global\\VaxenPingKurulum', 'Local\\VaxenPingSinama')
        const parts = text.split('\'C:\\VaxenPing\'')
        const standIn = readFileSync(join(import.meta.dirname, 'helpers/windowsStandIn.ps1'), 'utf8').slice(1)
        const settings = readJson(join(program, 'settings.json'))

        assert.equal(parts.length, 2)
        assert.match(text, /'Local\\VaxenPingSinama'/)
        writeFileSync(common, `\uFEFF$PSModuleAutoLoadingPreference = 'None'
Import-Module Microsoft.PowerShell.Management, Microsoft.PowerShell.Utility, Microsoft.PowerShell.Security
Import-Module NetTCPIP -Function Get-NetTCPConnection
${parts.join('$env:TEST_ROOT')}
${standIn}`)
        writeFileSync(join(program, 'settings.json'), JSON.stringify({
            ...settings,
            publicOrigin: `http://127.0.0.1:${ports[0]}`,
            port: ports[0],
            databasePort: ports[1]
        }))
    }

    function addVariant(name, from) {
        const folder = join(packages, name)
        const program = join(folder, 'program')

        cpSync(join(packages, from), folder, { recursive: true })

        const settings = readJson(join(program, 'settings.json'))

        writeFileSync(join(program, 'settings.json'), JSON.stringify({ ...settings, version: `${settings.version}-${name}` }))
        rmSync(join(program, 'dosyalar.txt'))
        writeFileSync(join(program, 'dosyalar.txt'), packageList(folder))
    }

    before(async () => {
        work = realpathSync.native(mkdtempSync(join(tmpdir(), 'vaxenping-paket-')))
        packages = join(work, 'paketler [ığş] & (1)')
        ports = await findPorts()
        outer = await listen()

        const patched = join(work, 'patched')

        cpSync(source, patched, { recursive: true })
        preparePatched(patched)
        preparePackages(patched, packages, packageList)
        removeFolder(patched)
        addVariant('paket1b', 'paket1')
    })

    after(async () => {
        outer?.close()
        if (work) removeFolder(work)
    })

    function run(file, args, place, { env = {}, cwd = work, input = '\r\n' } = {}) {
        const outerUrl = `postgresql://outer:outer@127.0.0.1:${outer.address().port}/outer`

        return new Promise((done, fail) => {
            let isLate = false
            const child = execFile(file, args, {
                cwd,
                encoding: 'utf8',
                windowsHide: true,
                maxBuffer: 1 << 26,
                env: {
                    ...process.env,
                    DATABASE_URL: outerUrl,
                    DATABASE_ADMIN_URL: outerUrl,
                    PGHOST: '127.0.0.1',
                    PGPORT: String(outer.address().port),
                    TEST_OUTER_URL: outerUrl,
                    TEST_OUTER_PORT: String(outer.address().port),
                    TEST_ROOT: place.root,
                    TEST_STAND_IN: place.standIn,
                    ...env
                }
            }, (error, stdout, stderr) => {
                const output = stdout.trim() + stderr

                clearTimeout(limit)
                place.outputs.push(output)
                if (isLate) fail(new Error(`${file} ${args.join(' ')} or a process that holds its output did not end in ${TIMEOUT_MINUTES} minutes\n${output}`))
                else if (error?.killed) fail(new Error(`${file} ${args.join(' ')} was stopped: ${error.message}\n${output}`))
                else done({ status: child.exitCode, output })
            })

            const limit = setTimeout(() => {
                isLate = true
                child.kill()
                child.stdout.destroy()
                child.stderr.destroy()
            }, TIMEOUT_MINUTES * 60_000)

            place.child = child
            child.stdin.on('error', () => {})
            child.stdin.end(input)
        })
    }

    const runScript = (place, file, args = [], options) =>
        run('powershell.exe', [...SHELL, '-File', file, ...args], place, options)

    const install = (place, name, env) => runScript(place, join(packages, name, 'program/install.ps1'), ['-Quiet'], { env })

    async function installWell(place, name, env) {
        const { status, output } = await install(place, name, env)

        assert.equal(status, 0, output)
        assert.match(output, /Tamam\. VaxenPing .* çalışıyor/)

        return output
    }

    async function cutOff(place, name, cut) {
        const file = join(place.standIn, 'cut.txt')
        const { status, output } = await install(place, name, { TEST_CUT: cut })

        assert.ok(existsSync(file), `${cut} was never reached\n${output}`)
        assert.equal(readFileSync(file, 'utf8'), cut)
        assert.notEqual(status, 0, output)
        assert.doesNotMatch(output, /Tamam\.|Olmadı\./, `${cut} did not cut off`)
    }

    async function control(place, script) {
        const file = join(place.folder, 'control.ps1')

        writeFileSync(file, `\uFEFF. '${join(packages, 'paket1/program/common.ps1')}'\n${script}\n`)

        const { status, output } = await runScript(place, file)

        assert.equal(status, 0, output)

        return output
    }

    async function showStatus(place, from = join(place.root, 'program')) {
        return runScript(place, join(from, 'status.ps1'), ['-Quiet'])
    }

    async function makePlace(t) {
        const folder = mkdtempSync(join(work, 'yer-'))
        const place = { folder, root: join(folder, 'VaxenPing'), standIn: join(folder, 'stand-in'), outputs: [] }

        mkdirSync(place.standIn)
        t.after(async () => {
            await control(place, 'Stop-Below $root')
            removeFolder(folder)
        })

        return place
    }

    const callsOf = place => existsSync(join(place.standIn, 'calls.txt'))
        ? readFileSync(join(place.standIn, 'calls.txt'), 'utf8').trim().split('\n')
        : []
    const count = (place, name) => callsOf(place).filter(call => call === name).length
    const settingsOf = place => readFileSync(join(place.root, 'veri/ayarlar.env'), 'utf8')
    const versionOf = place => readJson(join(place.root, 'program/settings.json')).version
    const packageVersion = name => readJson(join(packages, name, 'program/settings.json')).version
    const backupsOf = (place, kind) => readdirSync(join(place.root, 'veri/yedek')).filter(name => name.startsWith(`${kind}-`) && name.endsWith('.dump'))

    async function query(place, sql, values) {
        const client = new pg.Client({ connectionString: parseEnv(settingsOf(place)).DATABASE_URL })

        client.on('error', () => {})
        await client.connect()

        try {
            return (await client.query(sql, values)).rows
        } finally {
            await client.end()
        }
    }

    async function isHealthy() {
        try {
            const answer = await fetch(`http://127.0.0.1:${ports[0]}/api/health`, { signal: AbortSignal.timeout(3000) })

            return answer.ok && (await answer.json()).status === 'ok'
        } catch {
            return false
        }
    }

    async function waitFor(text, condition, seconds = 60) {
        const end = Date.now() + seconds * 1000

        while (!await condition()) {
            assert.ok(Date.now() < end, `${text} did not happen in ${seconds} s`)
            await sleep(20)
        }
    }

    async function addData(place, logs = 20_000) {
        const answer = await fetch(`http://127.0.0.1:${ports[0]}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Real-IP': '203.0.113.7' },
            body: JSON.stringify({ username: 'sinama', email: 'sinama@example.com', password: 'Sinama-12345678', confirmPassword: 'Sinama-12345678' })
        })

        assert.equal(answer.status, 201, await answer.text())
        await query(place, `INSERT INTO "Endpoint" (id, "userId", name, url, "isPaused", "updatedAt")
            SELECT 'e1', id, 'ığüşöç İ 漢', 'https://example.com', true, now() FROM "User"`)
        await query(place, `INSERT INTO "CheckLog" (id, "endpointId", status, "responseTime", "errorMessage")
            SELECT 'log-' || n, 'e1', 'ONLINE', n, md5(n::text) FROM generate_series(1, $1::int) n`, [logs])
    }

    async function readData(place) {
        const [users] = await query(place, 'SELECT count(*)::int AS count, md5(string_agg(id || username || email || "passwordHash" || role, \',\' ORDER BY id)) AS hash FROM "User"')
        const [endpoints] = await query(place, 'SELECT md5(string_agg(id || name || url || "userId", \',\' ORDER BY id)) AS hash FROM "Endpoint"')
        const [logs] = await query(place, 'SELECT count(*)::int AS count, md5(string_agg(id || "responseTime" || "errorMessage" || "checkedAt", \',\' ORDER BY id)) AS hash FROM "CheckLog"')

        assert.equal(users.count, 1)

        return { users, endpoints, logs }
    }

    const countUsers = async place => (await query(place, 'SELECT count(*)::int AS count FROM "User"'))[0].count

    const readMigrations = async place =>
        (await query(place, 'SELECT migration_name AS name FROM "_prisma_migrations" ORDER BY 1')).map(row => row.name)

    async function assertInstalled(place, name, { previous } = {}) {
        assert.ok(await isHealthy())
        assert.equal(versionOf(place), packageVersion(name))
        assert.ok(existsSync(join(place.root, 'program/saglam.txt')))
        assert.equal(existsSync(join(place.root, 'veri/postgres-yeni')), false)
        assert.equal(existsSync(join(place.root, 'veri/parola.tmp')), false)
        assert.equal(existsSync(join(place.root, 'program-eski/goc-basladi.txt')), false)
        if (previous) assert.equal(readJson(join(place.root, 'program-eski/settings.json')).version, packageVersion(previous))

        for (const [task, triggers] of Object.entries(ALL_TASKS)) {
            assert.deepEqual(readJson(join(place.standIn, `${task}.json`)).Triggers, triggers, task)
        }

        const expected = readdirSync(join(packages, name, 'program/migrations')).sort()

        assert.deepEqual(await readMigrations(place), expected)

        const { rows } = await readAsAdmin(place, 'SELECT datname FROM pg_database WHERE NOT datistemplate ORDER BY 1')

        assert.deepEqual(rows.map(row => row.datname), ['postgres', 'vaxenping'])

        const { status, output } = await showStatus(place)

        assert.equal(status, 0, output)
        for (const pattern of [/Sunucu +çalışıyor/, /Veritabanı +çalışıyor/, /Kendisi başlar +evet/, /cevap veriyor/, /henüz yok/, /ayarlanmadı/, /açık, herkes/]) {
            assert.match(output, pattern)
        }
        assert.ok(output.includes(packageVersion(name)), output)
        assertNoSecret(place)
        assert.equal(outerConnections, 0)
    }

    async function readAsAdmin(place, sql) {
        const url = parseEnv(readFileSync(join(place.root, 'veri/yonetici.env'), 'utf8')).DATABASE_ADMIN_URL
        const client = new pg.Client({ connectionString: url })

        client.on('error', () => {})
        await client.connect()

        try {
            return await client.query(sql)
        } finally {
            await client.end()
        }
    }

    function assertNoSecret(place) {
        const secrets = ['ayarlar.env', 'yonetici.env'].map(name => readFileSync(join(place.root, 'veri', name), 'utf8').match(/:([0-9a-f]{64})@/)[1])
        const logs = ['log', 'veri/postgres/log'].flatMap(name => readdirSync(join(place.root, name)).map(file => readFileSync(join(place.root, name, file), 'utf8')))

        for (const text of [...place.outputs, ...logs]) {
            for (const secret of secrets) assert.ok(!text.includes(secret), 'A password is in an output or a log')
        }
    }

    function assertWayBack(place) {
        for (const name of MARKS) {
            assert.equal(existsSync(join(place.root, 'program', name)), name === 'kayit-yedegi.txt', name)
        }
        assert.equal(existsSync(join(place.root, 'program-eski')), false)
    }

    async function measure(t, name, work) {
        const controller = new AbortController()
        const start = Date.now()
        let last = start
        let longest = 0
        const probe = (async () => {
            while (!controller.signal.aborted) {
                if (await isHealthy()) {
                    longest = Math.max(longest, Date.now() - last)
                    last = Date.now()
                }
                await sleep(50)
            }
        })()

        try {
            return await work()
        } finally {
            t.diagnostic(`${name}: ${((Date.now() - start) / 1000).toFixed(1)} s, without an answer for ${(longest / 1000).toFixed(1)} s`)
            controller.abort()
            await probe
        }
    }

    test('contains exactly the files of its list', () => {
        assert.equal(
            readFileSync(join(source, 'program/dosyalar.txt'), 'utf8').split('\n').sort().join('\n'),
            packageList(source).split('\n').filter(line => !line.endsWith(' program\\dosyalar.txt')).sort().join('\n')
        )
    })

    test('installs with Kur.cmd and keeps the server running', async (t) => {
        const place = await makePlace(t)
        const missing = await showStatus(place, join(packages, 'paket1/program'))

        assert.equal(missing.status, 1)
        assert.match(missing.output, /kurulu değil/)

        const { status, output } = await measure(t, 'First installation', () =>
            run('cmd.exe', ['/d', '/c', '.\\Kur.cmd'], place, { cwd: join(packages, 'paket1') }))

        assert.equal(status, 0, output)
        await assertInstalled(place, 'paket1')
        await addData(place)

        const idle = await control(place, IDLE)
        for (const line of idle.split(/\r?\n/)) t.diagnostic(`Idle, ${line}`)

        const data = await readData(place)

        await control(place, 'Start-ScheduledTask $backupTask')
        await waitFor('The nightly backup', () => backupsOf(place, 'gece').length === 1)
        await waitFor('The line in the log', () => existsSync(join(place.root, 'log/yedek.log')))
        assert.match(readFileSync(join(place.root, 'log/yedek.log'), 'utf8'), /Backup written and checked/)
        assert.match((await showStatus(place)).output, /Son gece yedeği +\d\d\./)

        await control(place, 'Get-NetTCPConnection -State Listen -LocalPort (Read-Settings $program).port | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }')
        await waitFor('The end of the app', async () => !await isHealthy())
        await waitFor('A new app', isHealthy)

        await control(place, 'Stop-ScheduledTask $serverTask')
        const stopped = await showStatus(place)
        assert.equal(stopped.status, 1)
        assert.match(stopped.output, /Sunucu +çalışmıyor/)
        assert.match(stopped.output, /Veritabanı +çalışıyor/)
        assert.match(stopped.output, /5 dakika bekle/)

        await control(place, 'Start-ScheduledTask $serverTask; if (-not (Wait-Healthy (Read-Settings $program))) { throw "Not healthy" }; Stop-Below (Join-Path $program postgres)')
        const broken = await showStatus(place)
        assert.equal(broken.status, 1)
        assert.match(broken.output, /Veritabanı +çalışmıyor/)

        await control(place, 'Restart-Machine')
        await waitFor('The answer after a restart', isHealthy)
        assert.deepEqual(await readData(place), data)
        assert.equal(outerConnections, 0)
    })

    for (const [name, cut] of [
        ['initdb, before the folder has its name', 'after initdb.exe'],
        ['initdb', 'before Write-DatabaseConfig 1'],
        ['setup', 'after setup.mjs'],
        ['migrate', 'after migrate.mjs']
    ]) {
        test(`repeats a first installation that was cut off after ${name}`, async (t) => {
            const place = await makePlace(t)

            await cutOff(place, 'paket1', cut)

            const settings = settingsOf(place)
            const { status, output } = await showStatus(place)

            assert.equal(status, 1)
            assert.match(output, /Sunucu +çalışmıyor/)
            assert.match(output, /Kendisi başlar +hayır/)
            assert.match(output, /Kur\.cmd/)
            await installWell(place, 'paket1')
            await assertInstalled(place, 'paket1')
            assert.equal(settingsOf(place), settings)
        })
    }

    async function startInstalled(t, logs) {
        const place = await makePlace(t)

        await installWell(place, 'paket1')
        await addData(place, logs)

        return { place, data: await readData(place), settings: settingsOf(place) }
    }

    test('updates without and with a migration, and refuses an older package', async (t) => {
        const { place, data, settings } = await startInstalled(t)

        await measure(t, 'Update without a migration', () => installWell(place, 'paket1b'))
        await assertInstalled(place, 'paket1b', { previous: 'paket1' })
        assert.deepEqual(await readData(place), data)

        await measure(t, 'Update with a migration, only the main process of the task ends', () => installWell(place, 'paket2', { TEST_STOPS_ONLY_MAIN: '1' }))
        await assertInstalled(place, 'paket2', { previous: 'paket1b' })
        assert.ok((await readMigrations(place)).includes(PROBE))
        assert.deepEqual(await readData(place), data)
        assert.equal(settingsOf(place), settings)
        assert.equal(backupsOf(place, 'guncelleme').length, 2)
        assert.equal(count(place, 'restore.mjs'), 0)

        const starts = count(place, 'start VaxenPing Sunucu')
        const { status, output } = await install(place, 'paket1')

        assert.equal(status, 1)
        assert.match(output, /daha eski bir paket/)
        assert.ok(output.includes(`Teknik bilgi: The database has the migration ${PROBE}, which this version does not know`), output)
        assert.equal(count(place, 'start VaxenPing Sunucu'), starts)
        await assertInstalled(place, 'paket2', { previous: 'paket1b' })
    })

    test('brings the old program and the old data back when the new app is not healthy', async (t) => {
        const { place, data } = await startInstalled(t)
        const { status, output } = await measure(t, 'Failed update', () => install(place, 'paket3'))

        assert.equal(status, 1)
        assert.match(output, /Yeni sunucu sağlıklı çalışmadı/)
        assert.match(output, /Eski sürüm yeniden çalışıyor, kayıtlar duruyor/)
        assert.equal(count(place, 'restore.mjs'), 1)
        assertWayBack(place)
        await assertInstalled(place, 'paket1')
        assert.deepEqual(await readData(place), data)
    })

    for (const [name, cut, first, restores, users] of [
        ['during the swap', 'before Move-Folder 2', 'paket2', 0, null],
        ['after the migration', 'after migrate.mjs', 'paket2', 0, 1],
        ['after the migration of a bad version', 'after migrate.mjs', 'paket3', 1, 0],
        ['after the restore', 'after restore.mjs', 'paket3', 1, 1]
    ]) {
        for (const restarts of [false, true]) {
            test(`loses nothing when an update is cut off ${name}${restarts ? ' by a restart' : ''}`, async (t) => {
                const { place, data } = await startInstalled(t)

                await cutOff(place, first, cut)
                if (users !== null) assert.equal(await countUsers(place), users)
                if (restarts) await control(place, 'Restart-Machine')
                assert.equal(await isHealthy(), false)

                const { status, output } = await showStatus(place, join(packages, 'paket1/program'))

                assert.equal(status, 1)
                assert.match(output, /yarım kalmış|Kendisi başlar +hayır/)
                assert.match(output, /Kur\.cmd/)
                await installWell(place, 'paket2')
                assert.equal(count(place, 'restore.mjs'), restores)
                await assertInstalled(place, 'paket2')
                assert.deepEqual(await readData(place), data)
            })
        }
    }

    test('loses nothing when an update is cut off during the restore', async (t) => {
        const { place, data } = await startInstalled(t, 300_000)
        const update = install(place, 'paket3')

        await control(place, `
            $mark = Join-Path $previous $startedName
            $end = (Get-Date).AddSeconds(180)
            while (-not ((Test-Path -LiteralPath $mark) -and (Get-OwnProcess | Where-Object { $_.Name -eq 'pg_restore' }))) {
                if ((Get-Date) -gt $end) { throw 'The restore did not start' }
            }
            Start-Sleep -Milliseconds 200
            Stop-Process -Id ${place.child.pid} -Force
            Restart-Machine`)
        assert.doesNotMatch((await update).output, /Eski sürüm yeniden|Eski sürüme dönülemedi|Olmadı\./)
        await waitFor('The database', () => countUsers(place).then(() => true, () => false))
        assert.equal(await countUsers(place), 0)
        assert.equal((await readAsAdmin(place, 'SELECT 1 FROM pg_database WHERE datname = \'vaxenping_geri\'')).rows.length, 1)
        assert.equal(count(place, 'restore.mjs'), 1)
        await installWell(place, 'paket2')
        assert.equal(count(place, 'restore.mjs'), 2)
        await assertInstalled(place, 'paket2')
        assert.deepEqual(await readData(place), data)
    })

    test('removes the program, installs over the kept data and removes everything', async (t) => {
        const { place, data, settings } = await startInstalled(t)
        const removed = await runScript(place, join(place.root, 'program/uninstall.ps1'), ['-Quiet'])

        assert.equal(removed.status, 0, removed.output)
        assert.match(removed.output, /duruyor/)
        assert.deepEqual(readdirSync(place.root).sort(), ['log', 'veri'])
        assert.deepEqual(readdirSync(place.standIn), ['calls.txt'])
        assert.equal(await isHealthy(), false)

        const kept = await showStatus(place, join(packages, 'paket1/program'))
        assert.equal(kept.status, 1)
        assert.match(kept.output, /VaxenPing kurulu değil\. Kayıtlar ve ayarlar duruyor/)

        await installWell(place, 'paket2')
        await assertInstalled(place, 'paket2')
        assert.deepEqual(await readData(place), data)
        assert.equal(settingsOf(place), settings)
        assert.equal(backupsOf(place, 'guncelleme').length, 1)

        const deleted = await runScript(place, join(place.root, 'program/uninstall.ps1'), ['-Quiet', '-DeleteData'])
        assert.equal(deleted.status, 0, deleted.output)
        assert.equal(existsSync(place.root), false)
        assert.match((await showStatus(place, join(packages, 'paket1/program'))).output, /kurulu değil/)
        assert.equal(outerConnections, 0)
    })
})
