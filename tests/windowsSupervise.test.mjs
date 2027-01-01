import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createLimitedLog } from '../deploy/windows/program/limited-log.mjs'
import { serverEnvironment, supervise } from '../deploy/windows/program/supervise.mjs'
import { describeSettings } from '../deploy/windows/program/tools/describe-settings.mjs'
import { waitUntil } from './helpers/waitUntil.mjs'

const settings = { version: '1', publicOrigin: 'https://ping.example.com', port: 4100, databasePort: 5440 }
const values = {
    DATABASE_URL: 'postgresql://inner',
    SMTP_URL: 'smtp://mail',
    MAIL_FROM: 'a@example.com',
    BLOCKED_TARGET_IPS: '203.0.113.10',
    ALLOWED_OWN_HOSTS: 'www.example.com',
    NUXT_PUBLIC_REGISTRATION_ENABLED: 'false'
}
const printEnvironment = `
    const { DATABASE_URL, SMTP_URL, MAIL_FROM, NUXT_PUBLIC_REGISTRATION_ENABLED } = process.env
    console.log(JSON.stringify({ DATABASE_URL, SMTP_URL, MAIL_FROM, NUXT_PUBLIC_REGISTRATION_ENABLED }))
`

function createRoot(t, server) {
    const root = mkdtempSync(join(tmpdir(), 'vaxenping-supervise-'))
    let stop = () => {}

    t.after(() => {
        stop()
        rmSync(root, { recursive: true, force: true, maxRetries: 10 })
    })
    for (const name of ['program/app/server', 'veri', 'log']) mkdirSync(join(root, name), { recursive: true })
    writeFileSync(join(root, 'program/settings.json'), JSON.stringify(settings))
    writeFileSync(join(root, 'program/app/server/index.mjs'), server)

    return {
        root,
        start: (restartDelayMs) => {
            stop = supervise(root, { restartDelayMs })

            return stop
        },
        envFile: join(root, 'veri/ayarlar.env'),
        readLog: () => existsSync(join(root, 'log/sunucu.log')) ? readFileSync(join(root, 'log/sunucu.log'), 'utf8') : ''
    }
}

const waitFor = check => waitUntil(check, 20_000)

const readEnvironments = log => log.split('\n')
    .filter(line => line.includes('{'))
    .map(line => JSON.parse(line.slice(line.indexOf('{'))))

test('The server gets only the known variables', () => {
    const env = serverEnvironment(settings, {
        ...values,
        NODE_OPTIONS: '--inspect',
        APP_URL: 'http://other',
        PORT: '1',
        MONITORING_ROLE: 'web'
    }, {
        SystemRoot: 'C:\\Windows',
        TEMP: 'C:\\Temp',
        TMP: 'C:\\Tmp',
        PATH: 'C:\\Tools',
        DATABASE_URL: 'outer',
        NODE_OPTIONS: '--inspect'
    })

    assert.deepEqual(env, {
        SystemRoot: 'C:\\Windows',
        TEMP: 'C:\\Temp',
        TMP: 'C:\\Tmp',
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: '4100',
        TRUSTED_PROXY_IP: '127.0.0.1',
        APP_URL: 'https://ping.example.com',
        ...values
    })
})

test('An empty value stays and a missing one is not added', () => {
    assert.equal(
        serverEnvironment(settings, { NUXT_PUBLIC_REGISTRATION_ENABLED: '' }, {}).NUXT_PUBLIC_REGISTRATION_ENABLED,
        ''
    )
    assert.equal('NUXT_PUBLIC_REGISTRATION_ENABLED' in serverEnvironment(settings, {}, {}), false)
})

test('A file with a BOM, CRLF and a quoted # is read', async (t) => {
    const { start, envFile, readLog } = createRoot(t, printEnvironment)

    writeFileSync(envFile, [
        '\uFEFF# x',
        'DATABASE_URL=postgresql://inner',
        'SMTP_URL="smtp://a:b#c@d"',
        'NUXT_PUBLIC_REGISTRATION_ENABLED=',
        ''
    ].join('\r\n'))

    start(60_000)
    await waitFor(() => readLog().includes('ended with code'))

    const [env] = readEnvironments(readLog())

    assert.equal(env.DATABASE_URL, 'postgresql://inner')
    assert.equal(env.SMTP_URL, 'smtp://a:b#c@d')
    assert.equal(env.NUXT_PUBLIC_REGISTRATION_ENABLED, '')
})

test('The server starts again after a crash and the file is read again', async (t) => {
    const { start, envFile, readLog } = createRoot(t, `${printEnvironment}\nconsole.error('broken')\nprocess.exitCode = 3`)

    writeFileSync(envFile, 'MAIL_FROM=first\n')

    start(50)
    await waitFor(() => readLog().includes('The server ended with code 3'))
    writeFileSync(envFile, 'MAIL_FROM=second\n')
    await waitFor(() => readEnvironments(readLog()).some(env => env.MAIL_FROM === 'second'))

    assert.equal(readEnvironments(readLog())[0].MAIL_FROM, 'first')
    assert.match(readLog(), /broken/)
})

test('A missing settings file is logged and tried again', async (t) => {
    const { start, envFile, readLog } = createRoot(t, printEnvironment)

    start(50)
    await waitFor(() => readLog().includes('ENOENT'))
    assert.deepEqual(readEnvironments(readLog()), [])

    writeFileSync(envFile, 'MAIL_FROM=late\n')
    await waitFor(() => readEnvironments(readLog()).some(env => env.MAIL_FROM === 'late'))
})

test('Nothing starts after the supervisor was stopped', async (t) => {
    const { start, envFile, readLog } = createRoot(t, `${printEnvironment}\nsetInterval(() => {}, 1000)`)

    writeFileSync(envFile, 'MAIL_FROM=first\n')

    const stop = start(10)

    await waitFor(() => readEnvironments(readLog()).length === 1)
    stop()
    await waitFor(() => readLog().includes('ended with code'))
    await new Promise(resolve => setTimeout(resolve, 300))

    assert.equal(readEnvironments(readLog()).length, 1)
})

test('The settings are described as the server understands them', () => {
    const { mail, registration, blocked } = describeSettings({})

    assert.deepEqual([mail, registration, blocked], [false, true, []])
    assert.equal(describeSettings({ SMTP_URL: 'x', MAIL_FROM: 'y' }).mail, true)
    assert.equal(describeSettings({ SMTP_URL: 'x', MAIL_FROM: '' }).mail, false)
    assert.equal(describeSettings({ SMTP_URL: '', MAIL_FROM: 'y' }).mail, false)

    for (const [value, expected] of [[' TRUE ', true], ['true', true], ['', false], ['1', false], ['false', false]]) {
        assert.equal(describeSettings({ NUXT_PUBLIC_REGISTRATION_ENABLED: value }).registration, expected, value)
    }

    assert.deepEqual(
        describeSettings({ BLOCKED_TARGET_IPS: ' 203.0.113.10 ,, 2001:db8::/64,' }).blocked,
        ['203.0.113.10', '2001:db8::/64']
    )
})

test('The log keeps one full file and the current one', (t) => {
    const { root } = createRoot(t, '')
    const file = join(root, 'log/test.log')
    const log = createLimitedLog(file, 1000)

    for (let index = 0; index < 100; index++) log(`line ${index}`)

    assert.deepEqual(readdirSync(join(root, 'log')).sort(), ['test.log', 'test.log.1'])
    assert.ok(statSync(file).size <= 1000)
    assert.ok(statSync(`${file}.1`).size <= 1000)
    assert.match(readFileSync(file, 'utf8'), /line 99/)
})

test('A log that cannot be written does not throw', (t) => {
    const { root } = createRoot(t, '')

    assert.doesNotThrow(() => createLimitedLog(join(root, 'missing/test.log'))('line'))
})
