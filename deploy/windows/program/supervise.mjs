import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { parseEnv } from 'node:util'
import { createLimitedLog } from './limited-log.mjs'

const RESTART_DELAY_MS = 5000
const PASSED_ON = ['SystemRoot', 'TEMP', 'TMP']
const SETTINGS = [
    'DATABASE_URL',
    'SMTP_URL',
    'MAIL_FROM',
    'BLOCKED_TARGET_IPS',
    'ALLOWED_OWN_HOSTS',
    'NUXT_PUBLIC_REGISTRATION_ENABLED'
]

const pick = (source, names) =>
    Object.fromEntries(names.filter(name => source[name] !== undefined).map(name => [name, source[name]]))

export function serverEnvironment(settings, values, env = process.env) {
    return {
        ...pick(env, PASSED_ON),
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: String(settings.port),
        TRUSTED_PROXY_IP: '127.0.0.1',
        APP_URL: settings.publicOrigin,
        ...pick(values, SETTINGS)
    }
}

export function supervise(root, { restartDelayMs = RESTART_DELAY_MS } = {}) {
    const program = join(root, 'program')
    const settings = JSON.parse(readFileSync(join(program, 'settings.json'), 'utf8'))
    const log = createLimitedLog(join(root, 'log', 'sunucu.log'))
    let child
    let restart
    let isStopped = false

    function startLater() {
        if (!isStopped) restart = setTimeout(start, restartDelayMs)
    }

    function start() {
        let values

        try {
            values = parseEnv(readFileSync(join(root, 'veri', 'ayarlar.env'), 'utf8'))
        } catch (error) {
            log(`The settings could not be read: ${error.code ?? error.name}`)
            startLater()
            return
        }

        child = spawn(process.execPath, [join(program, 'app', 'server', 'index.mjs')], {
            cwd: program,
            env: serverEnvironment(settings, values),
            stdio: ['ignore', 'pipe', 'pipe'],
            windowsHide: true
        })

        for (const stream of [child.stdout, child.stderr]) {
            createInterface({ input: stream }).on('line', log)
        }

        child.on('error', error => log(`The server could not be started: ${error.code}`))
        child.on('close', (code) => {
            log(`The server ended with code ${code}`)
            startLater()
        })
    }

    start()

    return () => {
        isStopped = true
        clearTimeout(restart)
        child?.kill()
    }
}

if (import.meta.main) {
    supervise(dirname(import.meta.dirname))
}
