import test from 'node:test'
import assert from 'node:assert/strict'
import { claimCheck, claimDueChecks, releaseCheck } from '../../server/queues/checkQueue.ts'
import { abortable } from '../../server/utils/abortable.ts'
import { addEndpoint, addUser, openTestDatabase, reset } from './helpers.mjs'

const { db, pool, close } = await openTestDatabase()

test.beforeEach(() => reset(db))
test.after(async () => {
    await reset(db)
    await close()
})

const getIds = claims => claims.map(({ id }) => id).sort()

const expire = id => db.$executeRaw`
    UPDATE "Endpoint" SET "checkLockedUntil" = now() AT TIME ZONE 'UTC' - interval '1 second' WHERE "id" = ${id}
`

async function getLease(id) {
    const [lease] = await db.$queryRaw`
        SELECT "checkLockToken" AS "token",
            EXTRACT(EPOCH FROM "checkLockedUntil" - now() AT TIME ZONE 'UTC')::float8 AS "seconds"
        FROM "Endpoint"
        WHERE "id" = ${id}
    `

    return lease
}

async function assertDue(db) {
    const never = await addEndpoint(db)
    const overdue = await addEndpoint(db, { interval: 60, lastCheckAt: { secondsAgo: 60 } })

    await addEndpoint(db, { interval: 60, lastCheckAt: { secondsAgo: 50 } })

    assert.deepEqual(getIds(await claimDueChecks(db, 10, [])), [never, overdue].sort())
}

async function assertLease(db) {
    const id = await addEndpoint(db, { timeout: 1000 })
    const [claim] = await claimDueChecks(db, 10, [])

    assert.equal(claim.id, id)
    assert.equal(claim.timeout, 1000)

    const { token, seconds } = await getLease(id)

    assert.equal(token, claim.token)
    assert.ok(Math.abs(seconds - 16) < 1, String(seconds))

    await expire(id)

    const manual = await claimCheck(db, id)
    const manualLease = await getLease(id)

    assert.deepEqual(manual, { id, token: manualLease.token, timeout: 1000 })
    assert.ok(Math.abs(manualLease.seconds - 16) < 1, String(manualLease.seconds))
}

test('Two claimers at once never get the same endpoint', async () => {
    const userId = await addUser(db)

    await Promise.all(Array.from({ length: 40 }, () => addEndpoint(db, { userId })))

    const claimed = []
    let batches

    do {
        batches = await Promise.all(Array.from({ length: 8 }, () => claimDueChecks(db, 10, [])))
        claimed.push(...getIds(batches.flat()))
    } while (batches.some(batch => batch.length) && claimed.length <= 40)

    assert.equal(claimed.length, 40)
    assert.equal(new Set(claimed).size, 40)
})

test('Never checked and overdue endpoints are due', () => assertDue(db))

test('Paused endpoints and those of disabled users are not claimed', async () => {
    await addEndpoint(db, { isPaused: true })
    await addEndpoint(db, { userId: await addUser(db, { isActive: false }) })

    assert.deepEqual(await claimDueChecks(db, 10, []), [])
})

test('An edited interval counts at once', async () => {
    const id = await addEndpoint(db, { interval: 60, lastCheckAt: { secondsAgo: 50 } })

    assert.deepEqual(await claimDueChecks(db, 10, []), [])

    await db.$executeRaw`UPDATE "Endpoint" SET "interval" = 30 WHERE "id" = ${id}`

    assert.deepEqual(getIds(await claimDueChecks(db, 10, [])), [id])
})

test('A locked row is skipped without waiting', { timeout: 5000 }, async () => {
    const locked = await addEndpoint(db)
    const others = [await addEndpoint(db), await addEndpoint(db)]
    const client = await pool.connect()

    try {
        await client.query('BEGIN')
        await client.query('SELECT 1 FROM "Endpoint" WHERE "id" = $1 FOR UPDATE', [locked])

        const claims = await abortable(claimDueChecks(db, 10, []), AbortSignal.timeout(1000))

        assert.deepEqual(getIds(claims), others.sort())
    } finally {
        await client.query('ROLLBACK')
        client.release()
    }

    assert.deepEqual(getIds(await claimDueChecks(db, 10, [])), [locked])
})

test('The oldest due endpoint comes first', async () => {
    await addEndpoint(db, { interval: 950, lastCheckAt: { secondsAgo: 1000 } })

    const longestDue = await addEndpoint(db, { interval: 10, lastCheckAt: { secondsAgo: 100 } })
    const never = await addEndpoint(db)

    assert.deepEqual(getIds(await claimDueChecks(db, 1, [])), [never])
    assert.deepEqual(getIds(await claimDueChecks(db, 1, [])), [longestDue])
})

test('Endpoints that come out of a hold do not go before a healthy overdue one', async () => {
    const neverChecked = await addEndpoint(db)
    const longOverdue = await addEndpoint(db, { interval: 10, lastCheckAt: { secondsAgo: 1000 } })

    for (const id of [neverChecked, longOverdue]) {
        await releaseCheck(db, await claimCheck(db, id), 5000)
        await expire(id)
    }

    const healthy = await addEndpoint(db, { interval: 10, lastCheckAt: { secondsAgo: 20 } })
    const added = await addEndpoint(db)

    assert.deepEqual(getIds(await claimDueChecks(db, 1, [])), [added])
    assert.deepEqual(getIds(await claimDueChecks(db, 1, [])), [healthy])
    assert.deepEqual(getIds(await claimDueChecks(db, 10, [])), [neverChecked, longOverdue].sort())
})

test('The lease lasts the timeout plus 15 seconds', () => assertLease(db))

test('An expired lease is claimed again with another token', async () => {
    const id = await addEndpoint(db)
    const [first] = await claimDueChecks(db, 10, [])

    assert.deepEqual(await claimDueChecks(db, 10, []), [])
    await expire(id)

    const [second] = await claimDueChecks(db, 10, [])

    assert.equal(second.id, id)
    assert.notEqual(second.token, first.token)
})

test('An id that is still running is left out', async () => {
    const running = await addEndpoint(db)
    const other = await addEndpoint(db)

    await claimCheck(db, running)
    await expire(running)

    assert.deepEqual(getIds(await claimDueChecks(db, 10, [running])), [other])
    assert.deepEqual(getIds(await claimDueChecks(db, 10, [])), [running])
})

test('A manual check and a scheduled one exclude each other', async () => {
    const scheduled = await addEndpoint(db)

    assert.equal((await claimDueChecks(db, 10, [])).length, 1)
    assert.equal(await claimCheck(db, scheduled), null)

    const manual = await addEndpoint(db)

    assert.equal((await claimCheck(db, manual)).id, manual)
    assert.deepEqual(await claimDueChecks(db, 10, []), [])

    const notDue = await addEndpoint(db, { lastCheckAt: { secondsAgo: 0 } })

    assert.equal((await claimCheck(db, notDue)).id, notDue)
})

test('Only the matching token releases the lease', async () => {
    const id = await addEndpoint(db)
    const first = await claimCheck(db, id)

    await expire(id)

    const second = await claimCheck(db, id)

    await releaseCheck(db, first)
    assert.equal((await getLease(id)).token, second.token)
    assert.equal(await claimCheck(db, id), null)

    await releaseCheck(db, second)
    assert.deepEqual(await getLease(id), { token: null, seconds: null })
})

test('A lease that is held keeps the endpoint back', async () => {
    const id = await addEndpoint(db)

    await releaseCheck(db, await claimCheck(db, id), 5000)

    assert.deepEqual(await claimDueChecks(db, 10, []), [])
    assert.equal((await getLease(id)).token, null)

    await expire(id)
    assert.deepEqual(getIds(await claimDueChecks(db, 10, [])), [id])
})

test('Deleting an endpoint during its check does no harm', async () => {
    const id = await addEndpoint(db)
    const claim = await claimCheck(db, id)

    await db.$executeRaw`DELETE FROM "Endpoint" WHERE "id" = ${id}`
    await releaseCheck(db, claim)
})

for (const timezone of ['Asia/Tokyo', 'America/New_York']) {
    test(`Another time zone in the session changes nothing: ${timezone}`, async (t) => {
        const other = await openTestDatabase({ timezone })

        t.after(() => other.close())

        assert.deepEqual(await other.db.$queryRaw`SELECT current_setting('TimeZone') AS "zone"`, [{ zone: timezone }])
        await assertDue(other.db)
        await reset(other.db)
        await assertLease(other.db)
    })
}
