import test from 'node:test'
import assert from 'node:assert/strict'
import { getErrorName } from '../server/utils/errorName.ts'

const secret = 'postgresql://user:password@host'

function prismaError(code, originalCode) {
    const error = Object.assign(new Error(secret), {
        code,
        ...(originalCode && { meta: { driverAdapterError: { cause: { originalCode, originalMessage: secret } } } })
    })

    error.name = 'PrismaClientKnownRequestError'

    return error
}

test('Only the name of an error is logged', () => {
    assert.equal(getErrorName(new TypeError(secret)), 'TypeError')
    assert.equal(getErrorName(secret), 'Unknown error')
})

test('The code of an error follows its name', () => {
    assert.equal(getErrorName(prismaError('P1001')), 'PrismaClientKnownRequestError P1001')
    assert.equal(getErrorName(prismaError('P2010', '40P01')), 'PrismaClientKnownRequestError 40P01')
})

test('A code that is not a plain code is left out', () => {
    assert.equal(getErrorName(prismaError(secret)), 'PrismaClientKnownRequestError')
    assert.equal(getErrorName(prismaError(20)), 'PrismaClientKnownRequestError')
})

test('A missing table or column names the command that adds it', () => {
    for (const error of [prismaError('P2021'), prismaError('P2022'), prismaError('P2010', '42P01'), prismaError('P2010', '42703')]) {
        assert.match(getErrorName(error), /^PrismaClientKnownRequestError \w+, run pnpm prisma migrate deploy$/)
    }
})
