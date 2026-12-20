import test from 'node:test'
import assert from 'node:assert/strict'
import { withPasswordLimit } from '../server/utils/passwordLimiter.ts'

const event = {
    node: {
        res: {
            setHeader() {}
        }
    }
}

test('Rejects the fifth concurrent operation', async () => {
    let release

    const gate = new Promise(resolve => {
        release = resolve
    })

    const operations = Array.from({ length: 4 }, () =>
        withPasswordLimit(event, () => gate)
    )

    try {
        await assert.rejects(
            withPasswordLimit(event, async () => true),
            { statusCode: 503 }
        )
    } finally {
        release()
        await Promise.all(operations)
    }

    const result = await withPasswordLimit(event, async () => true)

    assert.equal(result, true)
})

test('Releases capacity after an operation fails', async () => {
    for (let i = 0; i < 5; i++) {
        await assert.rejects(
            withPasswordLimit(event, async () => {
                throw new Error('Test error')
            }),
            { message: 'Test error' }
        )
    }

    const result = await withPasswordLimit(event, async () => true)

    assert.equal(result, true)
})