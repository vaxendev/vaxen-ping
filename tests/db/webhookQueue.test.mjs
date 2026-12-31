import test from 'node:test'
import assert from 'node:assert/strict'
import { claimDeliveries, saveDelivery } from '../../server/queues/webhookQueue.ts'
import { abortable } from '../../server/utils/abortable.ts'
import { addDelivery, addEndpoint, addUser, openTestDatabase, reset } from './helpers.mjs'

const { db, pool, close } = await openTestDatabase()

test.beforeEach(() => reset(db))
test.after(async () => {
    await reset(db)
    await close()
})

const webhookUrl = 'https://example.com/hook'
const retry = {
    status: 'PENDING', responseStatus: 500, errorMessage: 'The webhook answered with HTTP 500', retryInMs: 10_000
}
const delivered = { status: 'DELIVERED', responseStatus: 204, errorMessage: null, retryInMs: null }

const getIds = deliveries => deliveries.map(({ id }) => id).sort()

async function addReceiver({ enabled = true, url = webhookUrl, ...user } = {}) {
    const userId = await addUser(db, user)

    await db.$executeRaw`
        INSERT INTO "UserSettings" ("userId", "webhookEnabled", "webhookUrl", "updatedAt")
        VALUES (${userId}, ${enabled}, ${url}, now() AT TIME ZONE 'UTC')
    `

    return userId
}

const expire = id => db.$executeRaw`
    UPDATE "WebhookDelivery" SET "lockedUntil" = now() AT TIME ZONE 'UTC' - interval '1 second' WHERE "id" = ${id}
`

async function getDelivery(id) {
    const [delivery] = await db.$queryRaw`SELECT * FROM "WebhookDelivery" WHERE "id" = ${id}`

    return delivery
}

async function getSeconds(id) {
    const [seconds] = await db.$queryRaw`
        SELECT EXTRACT(EPOCH FROM "nextAttemptAt" - now() AT TIME ZONE 'UTC')::float8 AS "wait",
            EXTRACT(EPOCH FROM "lockedUntil" - now() AT TIME ZONE 'UTC')::float8 AS "lease",
            EXTRACT(EPOCH FROM now() AT TIME ZONE 'UTC' - "deliveredAt")::float8 AS "age"
        FROM "WebhookDelivery"
        WHERE "id" = ${id}
    `

    return seconds
}

const assertSeconds = (actual, expected) => {
    assert.notEqual(actual, null)
    assert.ok(Math.abs(actual - expected) < 1, String(actual))
}

test('Two claimers at once never get the same delivery', async () => {
    const userId = await addReceiver()

    await Promise.all(Array.from({ length: 300 }, () => addDelivery(db, { userId })))

    const claimed = []
    let batches

    do {
        batches = await Promise.all(Array.from({ length: 8 }, () => claimDeliveries(db, 50, [])))
        claimed.push(...getIds(batches.flat()))
    } while (batches.some(batch => batch.length) && claimed.length <= 300)

    assert.equal(claimed.length, 300)
    assert.equal(new Set(claimed).size, 300)
})

test('A locked row is skipped without waiting', { timeout: 5000 }, async () => {
    const userId = await addReceiver()
    const locked = await addDelivery(db, { userId })
    const others = [await addDelivery(db, { userId }), await addDelivery(db, { userId })]
    const client = await pool.connect()

    try {
        await client.query('BEGIN')
        await client.query('SELECT 1 FROM "WebhookDelivery" WHERE "id" = $1 FOR UPDATE', [locked])

        const claims = await abortable(claimDeliveries(db, 10, []), AbortSignal.timeout(1000))

        assert.deepEqual(getIds(claims), others.sort())
    } finally {
        await client.query('ROLLBACK')
        client.release()
    }

    assert.deepEqual(getIds(await claimDeliveries(db, 10, [])), [locked])
})

test('A claim counts the try and returns what is needed to send', async () => {
    const payload = { endpoint: { name: 'API' }, check: { status: 'OFFLINE' } }
    const id = await addDelivery(db, { userId: await addReceiver(), event: 'ENDPOINT_SLOW', payload })

    assert.deepEqual(await claimDeliveries(db, 10, []), [
        { id, attempts: 1, event: 'ENDPOINT_SLOW', payload, webhookUrl }
    ])
    assertSeconds((await getSeconds(id)).lease, 60)

    const { status, attempts } = await getDelivery(id)

    assert.deepEqual({ status, attempts }, { status: 'PENDING', attempts: 1 })
})

test('A delivery is not claimed before its next try', async () => {
    const id = await addDelivery(db, { userId: await addReceiver() })
    const [first] = await claimDeliveries(db, 10, [])

    assert.equal(await saveDelivery(db, first, retry), true)

    const { status, responseStatus, errorMessage, deliveredAt, lockedUntil } = await getDelivery(id)

    assert.deepEqual({ status, responseStatus, errorMessage, deliveredAt, lockedUntil }, {
        status: 'PENDING',
        responseStatus: 500,
        errorMessage: retry.errorMessage,
        deliveredAt: null,
        lockedUntil: null
    })
    assert.deepEqual(await claimDeliveries(db, 10, []), [])

    await db.$executeRaw`
        UPDATE "WebhookDelivery" SET "nextAttemptAt" = now() AT TIME ZONE 'UTC' - interval '1 second' WHERE "id" = ${id}
    `

    const [second] = await claimDeliveries(db, 10, [])

    assert.equal(second.id, id)
    assert.equal(second.attempts, 2)
})

for (const timezone of [undefined, 'Asia/Tokyo']) {
    test(`The next try is stored by the database clock: ${timezone ?? 'default time zone'}`, async (t) => {
        const other = await openTestDatabase({ timezone })

        t.after(() => other.close())

        const id = await addDelivery(db, { userId: await addReceiver() })
        const [delivery] = await claimDeliveries(other.db, 10, [])

        assertSeconds((await getSeconds(id)).lease, 60)
        await saveDelivery(other.db, delivery, { ...retry, retryInMs: 900_000 })
        assertSeconds((await getSeconds(id)).wait, 900)
        assert.deepEqual(await claimDeliveries(other.db, 10, []), [])
    })
}

test('An expired lease is claimed again', async () => {
    const id = await addDelivery(db, { userId: await addReceiver() })

    await claimDeliveries(db, 10, [])
    assert.deepEqual(await claimDeliveries(db, 10, []), [])

    await expire(id)
    assert.deepEqual(getIds(await claimDeliveries(db, 10, [])), [id])
})

test('An id that is still running is left out', async () => {
    const userId = await addReceiver()
    const running = await addDelivery(db, { userId })

    await claimDeliveries(db, 10, [])
    await expire(running)

    const other = await addDelivery(db, { userId })

    assert.deepEqual(getIds(await claimDeliveries(db, 10, [running])), [other])
    assert.deepEqual(getIds(await claimDeliveries(db, 10, [])), [running])
})

test('A late result does not overwrite the newer try', async () => {
    const id = await addDelivery(db, { userId: await addReceiver() })
    const [first] = await claimDeliveries(db, 10, [])

    await expire(id)

    const [second] = await claimDeliveries(db, 10, [])
    const before = await getDelivery(id)

    assert.equal(await saveDelivery(db, first, delivered), false)
    assert.deepEqual(await getDelivery(id), before)
    assert.equal(await saveDelivery(db, second, delivered), true)
    assert.equal((await getDelivery(id)).status, 'DELIVERED')
    assert.equal(await saveDelivery(db, second, retry), false)
    assert.equal((await getDelivery(id)).status, 'DELIVERED')
})

test('A delivery that crashes the process each time ends after five tries', async () => {
    const id = await addDelivery(db, { userId: await addReceiver() })

    for (let number = 1; number <= 5; number++) {
        const [delivery] = await claimDeliveries(db, 10, [])

        assert.equal(delivery.attempts, number)
        await expire(id)
    }

    assert.deepEqual(await claimDeliveries(db, 10, []), [])

    const { status, attempts, errorMessage, lockedUntil } = await getDelivery(id)

    assert.deepEqual({ status, attempts, errorMessage, lockedUntil }, {
        status: 'FAILED', attempts: 5, errorMessage: 'Could not reach the webhook', lockedUntil: null
    })
})

test('A webhook that was turned off fails without a try', async () => {
    const receivers = {
        disabled: await addReceiver({ enabled: false }),
        'no address': await addReceiver({ url: null }),
        'no settings': await addUser(db),
        'disabled user': await addReceiver({ isActive: false })
    }

    for (const [name, userId] of Object.entries(receivers)) {
        const id = await addDelivery(db, { userId })

        assert.deepEqual(await claimDeliveries(db, 10, []), [], name)

        const { status, attempts, errorMessage } = await getDelivery(id)

        assert.deepEqual({ status, attempts, errorMessage }, {
            status: 'FAILED', attempts: 0, errorMessage: 'Webhook is turned off'
        }, name)
    }
})

test('A delivered webhook keeps no error', async () => {
    const other = await openTestDatabase({ timezone: 'Asia/Tokyo' })

    try {
        const id = await addDelivery(db, {
            userId: await addReceiver(),
            attempts: 1,
            responseStatus: 500,
            errorMessage: retry.errorMessage,
            nextAttemptAt: { secondsAgo: 1 }
        })
        const [delivery] = await claimDeliveries(other.db, 10, [])

        assert.equal(await saveDelivery(other.db, delivery, delivered), true)

        const { status, responseStatus, errorMessage, lockedUntil, nextAttemptAt } = await getDelivery(id)

        assert.deepEqual({ status, responseStatus, errorMessage, lockedUntil, nextAttemptAt }, {
            status: 'DELIVERED', responseStatus: 204, errorMessage: null, lockedUntil: null, nextAttemptAt: null
        })
        assertSeconds((await getSeconds(id)).age, 0)
    } finally {
        await other.close()
    }
})

test('Deleting the user removes the deliveries, deleting the endpoint keeps them', async () => {
    const userId = await addReceiver()
    const endpointId = await addEndpoint(db, { userId })
    const id = await addDelivery(db, { userId, endpointId })

    await db.$executeRaw`DELETE FROM "Endpoint" WHERE "id" = ${endpointId}`
    assert.equal((await getDelivery(id)).endpointId, null)

    const [delivery] = await claimDeliveries(db, 10, [])

    assert.equal(delivery.id, id)

    await db.$executeRaw`DELETE FROM "User" WHERE "id" = ${userId}`
    assert.equal(await getDelivery(id), undefined)
    assert.equal(await saveDelivery(db, delivery, delivered), false)
})
