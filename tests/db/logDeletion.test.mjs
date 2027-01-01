import test from 'node:test'
import assert from 'node:assert/strict'
import { deleteExpiredLogs, deleteUserLogs } from '../../server/utils/logDeletion.ts'
import { addEndpoint, addUser, openTestDatabase, reset } from './helpers.mjs'

const { db, pool, close } = await openTestDatabase()
const DAY = 86_400

test.beforeEach(() => reset(db))
test.after(async () => {
    await reset(db)
    await close()
})

const addLogs = (endpointId, count, secondsAgo = 0) => db.$executeRaw`
    INSERT INTO "CheckLog" ("id", "endpointId", "status", "checkedAt")
    SELECT gen_random_uuid()::text, ${endpointId}::text, 'ONLINE',
        now() AT TIME ZONE 'UTC' - (${secondsAgo}::int + n * 0.001) * interval '1 second'
    FROM generate_series(1, ${count}::int) n
`

async function countLogs(endpointId) {
    const [{ count }] = await db.$queryRaw`
        SELECT count(*)::int AS "count" FROM "CheckLog" WHERE "endpointId" = ${endpointId}
    `

    return count
}

async function addRetention(days) {
    const userId = await addUser(db)

    await db.$executeRaw`
        INSERT INTO "UserSettings" ("userId", "logRetentionDays", "updatedAt") VALUES (${userId}, ${days}::int, now())
    `

    return addEndpoint(db, { userId })
}

function countStatements() {
    const deleted = []

    return {
        deleted,
        db: {
            $queryRaw: db.$queryRaw,
            $executeRaw: async (...args) => {
                const count = await db.$executeRaw(...args)

                deleted.push(count)

                return count
            }
        }
    }
}

test('All logs of a user are deleted in batches and those of others stay', async () => {
    const userId = await addUser(db)
    const ids = [await addEndpoint(db, { userId }), await addEndpoint(db, { userId }), await addEndpoint(db, { userId })]
    const other = await addEndpoint(db)
    const counted = countStatements()

    await addLogs(ids[0], 25)
    await addLogs(ids[1], 20)
    await addLogs(other, 5)

    assert.equal(await deleteUserLogs(counted.db, userId, 10), 45)
    assert.deepEqual(counted.deleted.toSorted((a, b) => b - a), [10, 10, 10, 10, 5, 0])
    assert.deepEqual(await Promise.all([...ids, other].map(countLogs)), [0, 0, 0, 5])
})

test('Logs that arrive during the deletion stay and do not prolong it', { timeout: 5000 }, async () => {
    const userId = await addUser(db)
    const id = await addEndpoint(db, { userId })

    await addLogs(id, 20, 60)

    const busy = {
        $queryRaw: db.$queryRaw,
        $executeRaw: async (...args) => {
            await addLogs(id, 10)

            return db.$executeRaw(...args)
        }
    }

    assert.equal(await deleteUserLogs(busy, userId, 10), 20)
    assert.equal(await countLogs(id), 30)
})

test('Rows that another deletion holds do not end the work early', { timeout: 5000 }, async (t) => {
    const userId = await addUser(db)
    const id = await addEndpoint(db, { userId })
    const client = await pool.connect()

    t.after(async () => {
        await client.query('ROLLBACK')
        client.release()
    })

    await addLogs(id, 35)
    await client.query('BEGIN')
    await client.query(`DELETE FROM "CheckLog" WHERE "id" IN (SELECT "id" FROM "CheckLog" ORDER BY "checkedAt" LIMIT 10)`)

    assert.equal(await deleteUserLogs(db, userId, 10), 25)
})

test('Expired logs are deleted in batches, by the retention of their user', async () => {
    const week = await addRetention(7)
    const quarter = await addRetention(90)
    const unset = await addEndpoint(db)
    const counted = countStatements()

    for (const id of [week, quarter, unset]) {
        await addLogs(id, 25, 40 * DAY)
        await addLogs(id, 3, 6 * DAY)
    }

    const now = new Date()

    assert.equal(await deleteExpiredLogs(counted.db, now, 7, 10), 25)
    assert.deepEqual(counted.deleted, [10, 10, 5])
    assert.deepEqual(await Promise.all([week, quarter, unset].map(countLogs)), [3, 28, 28])

    assert.equal(await deleteExpiredLogs(db, now, 30, 10), 25)
    assert.equal(await deleteExpiredLogs(db, now, 90, 10), 0)
    assert.deepEqual(await Promise.all([week, quarter, unset].map(countLogs)), [3, 28, 3])
})

test('The time zone of the session does not change which logs are expired', async (t) => {
    const other = await openTestDatabase({ timezone: 'Asia/Tokyo' })

    t.after(() => other.close())

    const id = await addRetention(7)

    await addLogs(id, 2, 7 * DAY + 60)
    await addLogs(id, 3, 7 * DAY - 60)

    assert.equal(await deleteExpiredLogs(other.db, new Date(), 7), 2)
    assert.equal(await countLogs(id), 3)
})
