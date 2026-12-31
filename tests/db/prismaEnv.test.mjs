import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { getPrismaEnv, getTestUrl, runPrisma } from './helpers.mjs'

const dotenv = fileURLToPath(new URL('../../node_modules/dotenv/dist/config.cjs', import.meta.url))

async function useDecoy(t, variables) {
    const folder = await mkdtemp(join(tmpdir(), 'vaxenping-'))
    const path = join(folder, '.env')

    await writeFile(path, 'DATABASE_URL=postgresql://decoy@127.0.0.1:1/decoy\nDECOY=yes\n')

    const names = Object.keys(process.env).filter(name => name.startsWith('DOTENV_'))
    const previous = Object.fromEntries(names.map(name => [name, process.env[name]]))

    for (const name of names) delete process.env[name]
    Object.assign(process.env, variables(path))

    t.after(async () => {
        for (const name of Object.keys(variables(path))) delete process.env[name]
        Object.assign(process.env, previous)
        await rm(folder, { recursive: true })
    })

    return folder
}

for (const prefix of ['DOTENV_', 'DOTENV_CONFIG_']) {
    test(`Prisma ignores an env file that ${prefix}OVERRIDE puts first`, async (t) => {
        await useDecoy(t, path => ({ [`${prefix}OVERRIDE`]: 'true', [`${prefix}PATH`]: path }))

        await runPrisma(['migrate', 'deploy'], getTestUrl())
    })

    test(`The env file of the folder is not read with ${prefix}OVERRIDE`, async (t) => {
        const folder = await useDecoy(t, () => ({ [`${prefix}OVERRIDE`]: 'true' }))
        const script = 'console.log(JSON.stringify([process.env.DATABASE_URL, process.env.DECOY ?? null]))'

        const { stdout } = await promisify(execFile)(process.execPath, ['--require', dotenv, '--eval', script], {
            cwd: folder,
            env: getPrismaEnv(getTestUrl())
        })

        assert.deepEqual(JSON.parse(stdout.trim().split('\n').at(-1)), [getTestUrl(), null])
    })
}
