import test from 'node:test'
import assert from 'node:assert/strict'
import { createMailProcessor } from '../server/utils/mailProcessor.ts'

const mail = attempts => ({ id: 'mail', type: 'PASSWORD_RESET', userId: 'user', attempts })

function setup(options) {
    const calls = []
    const run = createMailProcessor({
        process: async () => {
            calls.push(['process'])
            return 'done'
        },
        finish: async ({ attempts }) => {
            calls.push(['finish', attempts])
        },
        retry: async ({ attempts }, delayMs) => {
            calls.push(['retry', attempts, delayMs])
        },
        saveRetryMs: 1,
        ...options
    })

    return { calls, run }
}

test('A sent mail is finished', async () => {
    const { calls, run } = setup()

    await run(mail(1))

    assert.deepEqual(calls, [['process'], ['finish', 1]])
})

test('A failed try waits 10 and 20 seconds, the third ends', async () => {
    const { calls, run } = setup({ process: async () => 'retry' })

    for (const attempts of [1, 2, 3]) await run(mail(attempts))

    assert.deepEqual(calls, [['retry', 1, 10_000], ['retry', 2, 20_000], ['finish', 3]])
})

test('An unexpected error is retried', async (t) => {
    const log = t.mock.method(console, 'error', () => {})
    const { calls, run } = setup({
        process: async () => {
            throw new TypeError('secret')
        }
    })

    await run(mail(1))

    assert.deepEqual(calls, [['retry', 1, 10_000]])
    assert.deepEqual(log.mock.calls.map(call => call.arguments), [['[Mail] Unexpected error (TypeError)']])
})

test('A mail whose result could not be saved is not sent again', async (t) => {
    t.mock.method(console, 'error', () => {})
    let processed = 0
    let finished = 0
    const { run } = setup({
        process: async () => {
            processed++
            return 'done'
        },
        finish: async () => {
            finished++
            if (finished < 3) throw new Error('Database is away')
        }
    })

    await run(mail(1))

    assert.equal(processed, 1)
    assert.equal(finished, 3)
})
