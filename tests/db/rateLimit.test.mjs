import test from 'node:test'
import assert from 'node:assert/strict'
import { deleteExpiredRateLimits, hitRateLimit } from '../../server/utils/rateLimitStore.ts'
import { getTestUrl, openTestDatabase, reset, startDatabaseProxy } from './helpers.mjs'

const { db, close } = await openTestDatabase()

test.beforeEach(() => reset(db))
test.after(async () => {
    await reset(db)
    await close()
})

const upTo = length => Array.from({ length }, (_, index) => index + 1)

const hitInParallel = async (times, key) => {
    const hits = await Promise.all(upTo(times).map(() => hitRateLimit(db, key, 60)))

    return hits.map(hit => hit.count).sort((a, b) => a - b)
}

const readRows = () => db.$queryRaw`SELECT * FROM "RateLimit"`

const expireAll = () => db.$executeRaw`
    UPDATE "RateLimit" SET "expiresAt" = now() AT TIME ZONE 'UTC' - ${1}::int * interval '1 second'
`

test('Hits are counted and the window does not move', async () => {
    assert.equal((await hitRateLimit(db, 'a', 60)).count, 1)
    const [first] = await readRows()

    assert.equal((await hitRateLimit(db, 'a', 60)).count, 2)
    assert.equal((await hitRateLimit(db, 'a', 60)).count, 3)
    const [last] = await readRows()

    assert.deepEqual(last.expiresAt, first.expiresAt)
})

test('Parallel hits at the limit are all counted', async () => {
    const counts = await hitInParallel(50, 'a')

    assert.deepEqual(counts, upTo(50))
    assert.equal(counts.filter(count => count <= 20).length, 20)
})

test('Parallel hits at the end of a window start one new window', async () => {
    await hitInParallel(5, 'a')
    await expireAll()

    assert.deepEqual(await hitInParallel(20, 'a'), upTo(20))
})

test('The wait is never longer than the window', async () => {
    const hits = await Promise.all(upTo(50).map(index => hitRateLimit(db, `key-${index}`, 60)))

    for (const { retryAfter } of hits) assert.ok(retryAfter === 60 || retryAfter === 59, `${retryAfter}`)
})

test('Keys do not affect each other', async () => {
    await hitInParallel(3, 'a')

    assert.equal((await hitRateLimit(db, 'b', 60)).count, 1)
    assert.equal((await hitRateLimit(db, 'a', 60)).count, 4)
})

test('Any login name can be counted', async () => {
    assert.equal((await hitRateLimit(db, 'x'.repeat(100_000), 60)).count, 1)
    assert.equal((await hitRateLimit(db, 'a\0b', 60)).count, 1)

    const rows = await readRows()

    assert.equal(rows.length, 2)
    for (const { key } of rows) assert.match(key, /^[0-9a-f]{64}$/)
})

test('Only expired rows are deleted', async () => {
    await hitRateLimit(db, 'old', 60)
    await expireAll()
    await hitRateLimit(db, 'new', 60)

    assert.equal(await deleteExpiredRateLimits(db), 1)
    assert.equal((await readRows()).length, 1)
    assert.equal((await hitRateLimit(db, 'new', 60)).count, 2)
})

test('A row that is hit while expired rows are deleted loses no hit', async () => {
    for (let round = 0; round < 10; round++) {
        await expireAll()

        const [counts] = await Promise.all([
            hitInParallel(20, 'a'),
            deleteExpiredRateLimits(db),
            deleteExpiredRateLimits(db)
        ])

        assert.deepEqual(counts, upTo(20))
        assert.equal((await readRows())[0].count, 20)
    }
})

test('Another time zone in the session changes nothing', async (t) => {
    const tokyo = await openTestDatabase({ timezone: 'Asia/Tokyo' })
    t.after(() => tokyo.close())
    const newYork = await openTestDatabase({ timezone: 'America/New_York' })
    t.after(() => newYork.close())

    for (const [key, first, second] of [['a', tokyo, newYork], ['b', newYork, tokyo]]) {
        const hits = [await hitRateLimit(first.db, key, 60), await hitRateLimit(second.db, key, 60)]

        assert.deepEqual(hits.map(hit => hit.count), [1, 2])
        for (const { retryAfter } of hits) assert.ok(retryAfter > 50 && retryAfter <= 60, `${retryAfter}`)
    }

    assert.equal(await deleteExpiredRateLimits(tokyo.db), 0)
    assert.equal(await deleteExpiredRateLimits(newYork.db), 0)
})

test('A store that is away rejects', async (t) => {
    const proxy = await startDatabaseProxy(getTestUrl())
    t.after(() => proxy.close())
    const away = await openTestDatabase({ url: proxy.url })
    t.after(() => away.close())

    assert.equal((await hitRateLimit(away.db, 'a', 60)).count, 1)
    await proxy.stop()

    await assert.rejects(hitRateLimit(away.db, 'a', 60))
})
