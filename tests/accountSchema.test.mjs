import test from 'node:test'
import assert from 'node:assert/strict'
import { accountUpdateSchema, passwordChangeSchema } from '../shared/schemas/account.ts'
import { resetPasswordSchema, verifyEmailSchema } from '../shared/schemas/auth.ts'

const paths = result => result.error?.issues.map(issue => issue.path)
const token = 'a'.repeat(64)

test('An account update needs at least one change', () => {
    assert.equal(accountUpdateSchema.safeParse({}).success, false)
    assert.equal(accountUpdateSchema.safeParse({ currentPassword: 'x' }).success, false)
    assert.equal(accountUpdateSchema.safeParse({ username: 'new_name' }).success, true)
})

test('A new email needs the current password', () => {
    assert.deepEqual(paths(accountUpdateSchema.safeParse({ email: 'a@example.com' })), [['currentPassword']])
    assert.equal(accountUpdateSchema.safeParse({ email: 'a@example.com', currentPassword: 'x' }).success, true)
})

test('A new password must be confirmed and long enough', () => {
    const input = { currentPassword: 'x', password: 'long-enough', confirmPassword: 'long-enough' }

    assert.equal(passwordChangeSchema.safeParse(input).success, true)
    assert.deepEqual(paths(passwordChangeSchema.safeParse({ ...input, confirmPassword: 'different' })), [['confirmPassword']])
    assert.equal(passwordChangeSchema.safeParse({ ...input, password: '1234567', confirmPassword: '1234567' }).success, false)
})

test('A reset needs a well formed token and a confirmed password', () => {
    const input = { token, password: 'long-enough', confirmPassword: 'long-enough' }

    assert.equal(resetPasswordSchema.safeParse(input).success, true)
    assert.deepEqual(paths(resetPasswordSchema.safeParse({ ...input, token: 'x' })), [['token']])
    assert.deepEqual(paths(resetPasswordSchema.safeParse({ ...input, confirmPassword: 'different' })), [['confirmPassword']])
})

test('Verification needs a well formed token', () => {
    assert.equal(verifyEmailSchema.safeParse({ token }).success, true)
    assert.equal(verifyEmailSchema.safeParse({ token: token.toUpperCase() }).success, false)
})
