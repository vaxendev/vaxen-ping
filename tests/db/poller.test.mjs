import test from 'node:test'
import assert from 'node:assert/strict'
import { startPoller } from '../../server/workers/poller.ts'
import { waitUntil } from '../helpers/waitUntil.mjs'
import { getTestUrl, openTestDatabase, reset, startDatabaseProxy } from './helpers.mjs'

const proxy = await startDatabaseProxy(getTestUrl())
const { db, close } = await openTestDatabase({ url: proxy.url })

test.beforeEach(() => reset(db))
test.after(async () => {
    await reset(db)
    await close()
    await proxy.close()
})

test('The poller recovers after the database was away', async (t) => {
    const logs = []
    let successes = 0
    let failures = 0

    const poller = startPoller({
        name: 'Test',
        concurrency: 1,
        intervalMs: 10,
        retryMs: 50,
        claim: async () => {
            try {
                await db.$queryRaw`SELECT 1`
                successes++
            } catch (error) {
                failures++
                throw error
            }

            return []
        },
        run: async () => {},
        log: message => logs.push(message)
    })

    t.after(() => poller.close())

    await waitUntil(() => successes > 0)
    await proxy.stop()
    await waitUntil(() => failures > 0)

    const successesBefore = successes

    await proxy.start()
    await waitUntil(() => successes > successesBefore)

    assert.equal(logs.length, 1)
    assert.match(logs[0], /^\[Test\] Could not claim jobs \(\w+( \w+)?\)$/)
})
