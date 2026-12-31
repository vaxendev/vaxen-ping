import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { startPoller } from '../server/workers/poller.ts'
import { waitUntil } from './helpers/waitUntil.mjs'

const keepAlive = setInterval(() => {}, 1000)
test.after(() => clearInterval(keepAlive))

const jobs = (...ids) => ids.map(id => ({ id }))

function start(t, options) {
    const logs = []
    const poller = startPoller({
        name: 'Test',
        concurrency: 1,
        intervalMs: 5,
        retryMs: 5,
        closeTimeoutMs: 100,
        run: async () => {},
        log: message => logs.push(message),
        ...options
    })

    t.after(() => poller.close())

    return { poller, logs }
}

test('Only free slots are claimed', async (t) => {
    const claims = []
    const blocker = Promise.withResolvers()

    start(t, {
        concurrency: 3,
        claim: async (limit, runningIds) => {
            claims.push({ limit, runningIds })
            return claims.length === 1 ? jobs('a', 'b') : []
        },
        run: () => blocker.promise
    })
    await waitUntil(() => claims.length === 2)
    blocker.resolve()

    assert.deepEqual(claims[0], { limit: 3, runningIds: [] })
    assert.deepEqual(claims[1], { limit: 1, runningIds: ['a', 'b'] })
})

test('A full batch is followed by another claim as soon as a slot is free', async (t) => {
    const waiting = jobs('a', 'b', 'c')
    const ran = []

    start(t, {
        intervalMs: 60_000,
        claim: async limit => waiting.splice(0, limit),
        run: async ({ id }) => {
            await sleep(2)
            ran.push(id)
        }
    })
    await waitUntil(() => ran.length === 3)

    assert.deepEqual(ran, ['a', 'b', 'c'])
})

test('After a batch that is not full the poller waits', async (t) => {
    let claims = 0

    start(t, {
        intervalMs: 60_000,
        claim: async () => {
            claims++
            return []
        }
    })
    await sleep(30)

    assert.equal(claims, 1)
})

test('A finished job does not shorten the wait', async (t) => {
    let claims = 0
    let runs = 0

    start(t, {
        concurrency: 2,
        intervalMs: 60_000,
        claim: async () => {
            claims++
            return jobs('a')
        },
        run: async () => {
            runs++
        }
    })
    await sleep(30)

    assert.equal(runs, 1)
    assert.equal(claims, 1)
})

test('No claim is made while every slot is taken', async (t) => {
    const blocker = Promise.withResolvers()
    let claims = 0

    start(t, {
        concurrency: 2,
        claim: async () => {
            claims++
            return claims === 1 ? jobs('a', 'b') : []
        },
        run: () => blocker.promise
    })
    await sleep(30)
    assert.equal(claims, 1)

    blocker.resolve()
    await waitUntil(() => claims === 2)
})

test('A job that throws frees its slot and does not stop the poller', async (t) => {
    const waiting = jobs('a', 'b')
    const ran = []

    const { logs } = start(t, {
        claim: async limit => waiting.splice(0, limit),
        run: async ({ id }) => {
            ran.push(id)
            if (id === 'a') throw new TypeError('secret')
        }
    })
    await waitUntil(() => ran.length === 2)

    assert.deepEqual(ran, ['a', 'b'])
    assert.deepEqual(logs, ['[Test] Job failed (TypeError)'])
})

test('A failed claim is logged, waits and is repeated', async (t) => {
    const claimedAt = []
    let runs = 0

    const { logs } = start(t, {
        intervalMs: 60_000,
        retryMs: 40,
        claim: async () => {
            claimedAt.push(performance.now())
            if (claimedAt.length === 1) throw new Error('secret')
            return claimedAt.length === 2 ? jobs('a') : []
        },
        run: async () => {
            runs++
        }
    })
    await waitUntil(() => runs === 1)

    assert.ok(claimedAt[1] - claimedAt[0] >= 35)
    assert.deepEqual(logs, ['[Test] Could not claim jobs (Error)'])
})

test('A free slot does not shorten the wait after a failed claim', async (t) => {
    const job = Promise.withResolvers()
    let claims = 0

    const { logs } = start(t, {
        concurrency: 2,
        retryMs: 60_000,
        claim: async () => {
            claims++
            if (claims === 1) return jobs('a')
            throw new Error('secret')
        },
        run: () => job.promise
    })
    await waitUntil(() => logs.length === 1)
    job.resolve()
    await sleep(30)

    assert.equal(claims, 2)
})

test('A claim that never answers counts as failed', async (t) => {
    let claims = 0
    let runs = 0

    const { logs } = start(t, {
        intervalMs: 60_000,
        claimTimeoutMs: 10,
        claim: () => {
            claims++
            if (claims === 1) return new Promise(() => {})
            return Promise.resolve(claims === 2 ? jobs('a') : [])
        },
        run: async () => {
            runs++
        }
    })
    await waitUntil(() => runs > 0)

    assert.deepEqual(logs, ['[Test] Could not claim jobs (TimeoutError)'])
})

test('Jobs of a claim that answers too late are run', async (t) => {
    const late = Promise.withResolvers()
    const ran = []

    const { logs } = start(t, {
        retryMs: 60_000,
        claimTimeoutMs: 10,
        claim: () => late.promise,
        run: async ({ id }) => {
            ran.push(id)
        }
    })
    await waitUntil(() => logs.length === 1)
    late.resolve(jobs('a'))
    await waitUntil(() => ran.length === 1)

    assert.deepEqual(ran, ['a'])
})

test('A late job that already runs is not started twice', async (t) => {
    const late = Promise.withResolvers()
    const blocker = Promise.withResolvers()
    const ran = []
    let claims = 0

    start(t, {
        concurrency: 3,
        intervalMs: 60_000,
        claimTimeoutMs: 10,
        claim: () => {
            claims++
            return claims === 1 ? late.promise : Promise.resolve(jobs('a'))
        },
        run: ({ id }) => {
            ran.push(id)
            return blocker.promise
        }
    })
    await waitUntil(() => ran.length === 1)
    late.resolve(jobs('a', 'b'))
    await waitUntil(() => ran.includes('b'))
    blocker.resolve()

    assert.deepEqual(ran, ['a', 'b'])
})

test('No claim is made while late jobs exceed the concurrency', async (t) => {
    const late = Promise.withResolvers()
    const blocker = Promise.withResolvers()
    const limits = []
    const ran = []

    start(t, {
        concurrency: 2,
        claimTimeoutMs: 10,
        claim: (limit) => {
            limits.push(limit)
            if (limits.length === 1) return late.promise
            return Promise.resolve(limits.length === 2 ? jobs('c', 'd') : [])
        },
        run: ({ id }) => {
            ran.push(id)
            return id === 'a' ? Promise.resolve() : blocker.promise
        }
    })
    await waitUntil(() => ran.length === 2)
    late.resolve(jobs('a', 'b'))
    await waitUntil(() => ran.length === 4)
    await sleep(30)
    assert.deepEqual(limits, [2, 2])

    blocker.resolve()
    await waitUntil(() => limits.length > 2)
    assert.ok(limits.every(limit => limit > 0))
})

test('At most two claims without an answer are open', async (t) => {
    const claims = []
    const ran = []

    const { poller } = start(t, {
        claimTimeoutMs: 5,
        claim: () => {
            const claim = Promise.withResolvers()
            claims.push(claim)
            return claim.promise
        },
        run: async ({ id }) => {
            ran.push(id)
        }
    })
    await sleep(80)
    assert.equal(claims.length, 2)

    claims[0].resolve(jobs('a'))
    await waitUntil(() => claims.length === 3)
    await sleep(40)
    assert.equal(claims.length, 3)
    assert.deepEqual(ran, ['a'])

    claims[1].reject(new Error('secret'))
    await waitUntil(() => claims.length === 4)
    claims[3].resolve(jobs('b'))
    await waitUntil(() => ran.length === 2)
    await poller.close()
})

test('The jobs of a late claim are not run while the poller closes', async (t) => {
    const late = Promise.withResolvers()
    let runs = 0

    const { poller, logs } = start(t, {
        retryMs: 60_000,
        claimTimeoutMs: 10,
        claim: () => late.promise,
        run: async () => {
            runs++
        }
    })
    await waitUntil(() => logs.length === 1)
    const closed = poller.close()
    late.resolve(jobs('a'))
    await closed
    await sleep(10)

    assert.equal(runs, 0)
})

test('Close claims nothing new and waits for running jobs', async (t) => {
    const claimed = Promise.withResolvers()
    const finished = []
    let claims = 0

    const { poller } = start(t, {
        concurrency: 2,
        intervalMs: 1,
        closeTimeoutMs: 5000,
        claim: () => {
            claims++
            return claims === 1 ? Promise.resolve(jobs('a')) : claimed.promise
        },
        run: async ({ id }) => {
            await sleep(30)
            finished.push(id)
        }
    })
    await waitUntil(() => claims === 2)
    const closed = poller.close()
    claimed.resolve(jobs('b'))
    await closed

    assert.deepEqual(finished.sort(), ['a', 'b'])
    await sleep(20)
    assert.equal(claims, 2)
})

test('Close gives up after its time limit', async (t) => {
    let runs = 0

    const { poller } = start(t, {
        closeTimeoutMs: 20,
        claim: async () => jobs('a'),
        run: () => {
            runs++
            return new Promise(() => {})
        }
    })
    await waitUntil(() => runs === 1)
    const startedAt = performance.now()
    await poller.close()

    assert.ok(performance.now() - startedAt < 1000)
})
