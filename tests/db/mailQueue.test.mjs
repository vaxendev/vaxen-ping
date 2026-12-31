import test from 'node:test'
import assert from 'node:assert/strict'
import { addMail, claimMails, finishMail, retryMail } from '../../server/queues/mailQueue.ts'
import { addUser, openTestDatabase, reset } from './helpers.mjs'

const { db, pool, close } = await openTestDatabase()

test.beforeEach(() => reset(db))
test.after(async () => {
    await reset(db)
    await close()
})

const readRows = () => db.$queryRaw`SELECT * FROM "MailJob"`

const expireLeases = () => db.$executeRaw`
    UPDATE "MailJob" SET "lockedUntil" = now() AT TIME ZONE 'UTC' - ${1}::int * interval '1 second'
`

async function addMails(count) {
    const userId = await addUser(db)

    for (let index = 0; index < count; index++) await addMail(db, 'PASSWORD_RESET', userId)

    return userId
}

async function claimOne() {
    const mails = await claimMails(db, 5, [])

    assert.equal(mails.length, 1)

    return mails[0]
}

async function openTransaction(t) {
    const client = await pool.connect()

    await client.query('BEGIN')

    let isOpen = true
    const rollback = async () => {
        if (!isOpen) return

        isOpen = false
        await client.query('ROLLBACK')
        client.release()
    }

    t.after(rollback)

    return { client, rollback }
}

test('A new mail is claimed with its type and user', async () => {
    const userId = await addUser(db)

    await addMail(db, 'EMAIL_VERIFICATION', userId)
    const [row] = await readRows()

    assert.deepEqual(await claimMails(db, 5, []), [
        { id: row.id, type: 'EMAIL_VERIFICATION', userId, attempts: 1 }
    ])
    assert.deepEqual(await claimMails(db, 5, []), [])
})

test('Two claimers at once never get the same mail', async () => {
    await addMails(40)

    const batches = await Promise.all(Array.from({ length: 8 }, () => claimMails(db, 5, [])))
    const ids = batches.flat().map(mail => mail.id)

    assert.equal(new Set(ids).size, ids.length)
    for (const batch of batches) assert.ok(batch.length <= 5)

    const rest = await claimMails(db, 40, [])

    assert.equal(new Set([...ids, ...rest.map(mail => mail.id)]).size, 40)
    assert.equal(ids.length + rest.length, 40)
})

test('A locked row is skipped without waiting', { timeout: 5000 }, async (t) => {
    await addMails(3)
    const [locked] = await readRows()
    const { client, rollback } = await openTransaction(t)

    await client.query('SELECT "id" FROM "MailJob" WHERE "id" = $1 FOR UPDATE', [locked.id])

    const startedAt = performance.now()
    const mails = await claimMails(db, 5, [])

    assert.ok(performance.now() - startedAt < 1000)
    assert.equal(mails.length, 2)
    assert.ok(mails.every(mail => mail.id !== locked.id))

    await rollback()

    assert.equal((await claimOne()).id, locked.id)
})

test('A mail that waits for its next try is not claimed', async () => {
    await addMails(1)
    const mail = await claimOne()

    assert.equal(await retryMail(db, mail, 10_000), true)
    assert.deepEqual(await claimMails(db, 5, []), [])

    await db.$executeRaw`UPDATE "MailJob" SET "runAt" = "runAt" - ${11}::int * interval '1 second'`

    assert.deepEqual(await claimOne(), { ...mail, attempts: 2 })
})

test('An expired lease is claimed again', async () => {
    await addMails(1)
    const mail = await claimOne()

    assert.deepEqual(await claimMails(db, 5, []), [])
    await expireLeases()

    assert.deepEqual(await claimOne(), { ...mail, attempts: 2 })
})

test('An id that is still running is left out', async () => {
    await addMails(2)
    const [running, other] = await readRows()
    const mails = await claimMails(db, 5, [running.id])

    assert.deepEqual(mails.map(mail => mail.id), [other.id])
})

test('A late result does not end the newer try', async () => {
    await addMails(1)
    const first = await claimOne()

    await expireLeases()
    const second = await claimOne()
    const before = await readRows()

    assert.equal(await finishMail(db, first), false)
    assert.equal(await retryMail(db, first, 10_000), false)
    assert.deepEqual(await readRows(), before)

    assert.equal(await finishMail(db, second), true)
    assert.deepEqual(await readRows(), [])
})

test('A mail that crashes the process each time ends after three tries', async () => {
    await addMails(1)

    for (const attempts of [1, 2, 3]) {
        assert.equal((await claimOne()).attempts, attempts)
        await expireLeases()
    }

    assert.deepEqual(await claimMails(db, 5, []), [])
    assert.deepEqual(await readRows(), [])
})

test('Deleting the user removes the mail', async () => {
    const userId = await addMails(1)

    await db.$executeRaw`DELETE FROM "User" WHERE "id" = ${userId}::text`

    assert.deepEqual(await readRows(), [])
})

test('A mail that is written in a transaction disappears with it', async (t) => {
    const userId = await addUser(db)
    const { client, rollback } = await openTransaction(t)
    const tx = {
        $executeRaw: async (strings, ...values) =>
            (await client.query(strings.reduce((sql, part, index) => `${sql}$${index}${part}`), values)).rowCount
    }

    await addMail(tx, 'EMAIL_VERIFICATION', userId)
    assert.equal((await client.query('SELECT "id" FROM "MailJob"')).rowCount, 1)
    await rollback()

    assert.deepEqual(await readRows(), [])
})

test('Another time zone in the session changes nothing', async (t) => {
    const tokyo = await openTestDatabase({ timezone: 'Asia/Tokyo' })
    t.after(() => tokyo.close())

    await addMail(tokyo.db, 'PASSWORD_RESET', await addUser(db))
    const [{ age }] = await db.$queryRaw`
        SELECT extract(epoch FROM now() AT TIME ZONE 'UTC' - "createdAt")::float8 AS "age" FROM "MailJob"
    `

    assert.ok(Math.abs(age) < 5, `${age}`)

    const [mail] = await claimMails(tokyo.db, 5, [])

    assert.ok(mail)
    assert.deepEqual(await claimMails(db, 5, []), [])
    await retryMail(tokyo.db, mail, 10_000)

    const [{ wait }] = await db.$queryRaw`
        SELECT extract(epoch FROM "runAt" - now() AT TIME ZONE 'UTC')::float8 AS "wait" FROM "MailJob"
    `

    assert.ok(wait > 5 && wait <= 10.001, `${wait}`)
})
