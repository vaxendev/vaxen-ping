import test from 'node:test'
import assert from 'node:assert/strict'
import { PrismaPg } from '@prisma/adapter-pg'
import { getPoolConfig } from '../../server/utils/databasePool.ts'
import { startPoller } from '../../server/workers/poller.ts'
import { waitUntil } from '../helpers/waitUntil.mjs'
import { getTestUrl, startDatabaseProxy } from './helpers.mjs'

const query = sql => ({ sql, args: [], argTypes: [] })

async function openAdapter(t, url, timeouts) {
    const adapter = await new PrismaPg({ ...getPoolConfig(url), ...timeouts }).connect()

    t.after(() => adapter.dispose())

    return adapter
}

test('The server ends a statement before the client gives up', async (t) => {
    const config = getPoolConfig(getTestUrl())
    const adapter = await openAdapter(t, getTestUrl())
    const { rows } = await adapter.queryRaw(query('SHOW statement_timeout'))

    assert.deepEqual(rows, [['1min']])
    assert.ok(config.query_timeout > config.statement_timeout)
})

test('The poller goes on by itself after its connections died without a word', { timeout: 15_000 }, async (t) => {
    const proxy = await startDatabaseProxy(getTestUrl())

    t.after(() => proxy.close())

    const adapter = await openAdapter(t, proxy.url, {
        statement_timeout: 300,
        query_timeout: 400,
        connectionTimeoutMillis: 200
    })
    let started = 0
    let successes = 0

    const poller = startPoller({
        name: 'Test',
        concurrency: 1,
        intervalMs: 10,
        retryMs: 20,
        claimTimeoutMs: 50,
        claim: async () => {
            started++
            await adapter.queryRaw(query('SELECT 1'))
            successes++

            return []
        },
        run: async () => {},
        log: () => {}
    })

    t.after(() => poller.close())

    await waitUntil(() => successes > 2)
    proxy.silence()

    const startedBefore = started

    await waitUntil(() => started > startedBefore + 4)

    const successesBefore = successes

    proxy.answerNewConnections()
    await waitUntil(() => successes > successesBefore + 2)
})
