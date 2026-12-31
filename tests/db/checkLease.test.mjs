import test from 'node:test'
import assert from 'node:assert/strict'
import { createError } from 'h3'
import { claimCheck } from '../../server/queues/checkQueue.ts'
import { claimAndRun, runWithLease, saveCheck } from '../../server/services/checkLease.ts'
import { addEndpoint, openTestDatabase, reset } from './helpers.mjs'

const { db, close } = await openTestDatabase()

test.beforeEach(() => reset(db))
test.after(async () => {
    await reset(db)
    await close()
})

const target = { url: 'https://example.com', method: 'GET', expectedStatus: '2xx-3xx' }
const online = { status: 'ONLINE', isSlow: false, checkedAt: new Date('2027-01-01T12:00:00.123Z') }

const down = async () => { throw new Error('Database is down') }

async function getEndpoint(id) {
    const [endpoint] = await db.$queryRaw`SELECT * FROM "Endpoint" WHERE "id" = ${id}`

    return endpoint
}

async function getLease(id) {
    const [lease] = await db.$queryRaw`
        SELECT "checkLockToken" AS "token",
            EXTRACT(EPOCH FROM "checkLockedUntil" - now() AT TIME ZONE 'UTC')::float8 AS "seconds"
        FROM "Endpoint"
        WHERE "id" = ${id}
    `

    return lease
}

async function setup(values) {
    const id = await addEndpoint(db, values)

    return { id, claim: await claimCheck(db, id) }
}

test('The lease is released after a check', async () => {
    const { id, claim } = await setup()

    const result = await runWithLease(db, claim, async (running) => {
        assert.deepEqual(running, claim)
        assert.equal((await getLease(id)).token, claim.token)

        return 'result'
    })

    assert.equal(result, 'result')
    assert.deepEqual(await getLease(id), { token: null, seconds: null })
})

test('An unexpected error keeps the endpoint back for 5 seconds', async () => {
    const { id, claim } = await setup()
    const error = new Error('x')

    await assert.rejects(runWithLease(db, claim, async () => { throw error }), thrown => thrown === error)

    const { token, seconds } = await getLease(id)

    assert.equal(token, null)
    assert.ok(Math.abs(seconds - 5) < 1, String(seconds))
})

test('An H3 error releases at once', async () => {
    const { id, claim } = await setup()
    const error = createError({ statusCode: 409 })

    await assert.rejects(runWithLease(db, claim, async () => { throw error }), thrown => thrown === error)
    assert.deepEqual(await getLease(id), { token: null, seconds: null })
})

test('A release that fails does not hide the result', async () => {
    const { claim } = await setup()

    assert.equal(await runWithLease({ ...db, $executeRaw: down }, claim, async () => 'result'), 'result')
})

test('A manual check of a leased endpoint is refused', async () => {
    const { id } = await setup()
    let runs = 0

    await assert.rejects(claimAndRun(db, id, async () => { runs++ }), {
        statusCode: 409,
        statusMessage: 'Endpoint is already being checked'
    })
    assert.equal(runs, 0)
})

test('A manual check claims the endpoint and releases it', async () => {
    const id = await addEndpoint(db)

    const token = await claimAndRun(db, id, async (claim) => {
        assert.equal((await getLease(id)).token, claim.token)

        return claim.token
    })

    assert.ok(token)
    assert.deepEqual(await getLease(id), { token: null, seconds: null })
})

test('A manual check without a database is refused', async () => {
    let runs = 0

    await assert.rejects(claimAndRun({ $queryRaw: down, $executeRaw: down }, 'a', async () => { runs++ }), {
        statusCode: 503,
        statusMessage: 'Service temporarily unavailable'
    })
    assert.equal(runs, 0)
})

test('A result for another target is not saved', async () => {
    const edits = {
        url: id => db.$executeRaw`UPDATE "Endpoint" SET "url" = 'https://other.example' WHERE "id" = ${id}`,
        method: id => db.$executeRaw`UPDATE "Endpoint" SET "method" = 'HEAD' WHERE "id" = ${id}`,
        expectedStatus: id => db.$executeRaw`UPDATE "Endpoint" SET "expectedStatus" = '2xx' WHERE "id" = ${id}`
    }

    for (const [name, edit] of Object.entries(edits)) {
        const { id, claim } = await setup()

        await edit(id)
        assert.equal(await saveCheck(db, claim, target, online), false, name)

        const { status, lastCheckAt } = await getEndpoint(id)

        assert.deepEqual({ status, lastCheckAt }, { status: 'PENDING', lastCheckAt: null }, name)
    }

    const { id, claim } = await setup()

    await db.$executeRaw`DELETE FROM "Endpoint" WHERE "id" = ${id}`
    assert.equal(await saveCheck(db, claim, target, online), false)
})

test('A result with an old token is not saved', async () => {
    const { id, claim } = await setup()

    await db.$executeRaw`
        UPDATE "Endpoint" SET "checkLockedUntil" = now() AT TIME ZONE 'UTC' - interval '1 second' WHERE "id" = ${id}
    `

    const second = await claimCheck(db, id)

    assert.equal(await saveCheck(db, claim, target, online), false)
    assert.equal((await getEndpoint(id)).status, 'PENDING')
    assert.equal(await saveCheck(db, second, target, online), true)
    assert.equal((await getEndpoint(id)).status, 'ONLINE')
})

test('A pause or a new name, interval or timeout does not stop the result', async () => {
    const { id, claim } = await setup()

    await db.$executeRaw`
        UPDATE "Endpoint" SET "isPaused" = true, "name" = 'New', "interval" = 300, "timeout" = 9000 WHERE "id" = ${id}
    `

    assert.equal(await saveCheck(db, claim, target, { ...online, isSlow: true }), true)

    const { status, isSlow } = await getEndpoint(id)

    assert.deepEqual({ status, isSlow }, { status: 'ONLINE', isSlow: true })
})

test('The check time is stored in UTC', async (t) => {
    const other = await openTestDatabase({ timezone: 'Asia/Tokyo' })

    t.after(() => other.close())

    const { id, claim } = await setup({ updatedAt: { secondsAgo: 3600 } })
    const later = new Date('2027-01-01T12:01:00.456Z')
    const latest = new Date('2027-01-01T12:02:00.789Z')

    assert.equal(await saveCheck(other.db, claim, target, online), true)

    const first = await getEndpoint(id)

    assert.deepEqual(first.lastCheckAt, online.checkedAt)
    assert.deepEqual(first.statusChangedAt, online.checkedAt)

    const [{ age }] = await db.$queryRaw`
        SELECT EXTRACT(EPOCH FROM now() AT TIME ZONE 'UTC' - "updatedAt")::float8 AS "age"
        FROM "Endpoint"
        WHERE "id" = ${id}
    `

    assert.ok(Math.abs(age) < 1, String(age))

    await saveCheck(other.db, claim, target, { ...online, checkedAt: later })

    const second = await getEndpoint(id)

    assert.deepEqual(second.lastCheckAt, later)
    assert.deepEqual(second.statusChangedAt, online.checkedAt)

    await saveCheck(other.db, claim, target, { ...online, status: 'OFFLINE', checkedAt: latest })
    assert.deepEqual((await getEndpoint(id)).statusChangedAt, latest)
})
