import test from 'node:test'
import assert from 'node:assert/strict'
import { adminUserPatchSchema, adminUsersQuerySchema } from '../server/utils/adminSchema.ts'

for (const body of [
    { endpointLimit: 0 }, { endpointLimit: 1000 }, { isActive: false }, { endpointLimit: 5, isActive: true }
]) {
    test(`Patch accepts ${JSON.stringify(body)}`, () => {
        assert.deepEqual(adminUserPatchSchema.parse(body), body)
    })
}

for (const body of [
    { endpointLimit: -1 }, { endpointLimit: 1001 }, { endpointLimit: 1.5 }, { endpointLimit: '5' },
    { endpointLimit: null }, { isActive: 'false' }, { isActive: null },
    {}, { endpointLimit: undefined }, { role: 'ADMIN' }, { endpointLimit: 5, role: 'ADMIN' },
    { isActive: true, passwordHash: 'x' }
]) {
    test(`Patch rejects ${JSON.stringify(body)}`, () => {
        assert.equal(adminUserPatchSchema.safeParse(body).success, false)
    })
}

test('The user list defaults to the first 25 users', () => {
    assert.deepEqual(adminUsersQuerySchema.parse({}), { page: 1, pageSize: 25, search: '' })
})

test('The user list converts query strings', () => {
    assert.deepEqual(
        adminUsersQuerySchema.parse({ page: '2', pageSize: '200', search: ' ann ' }),
        { page: 2, pageSize: 200, search: 'ann' }
    )
})

for (const query of [
    { page: '0' }, { pageSize: '0' }, { pageSize: '201' }, { search: 'a\0b' }, { search: 'a'.repeat(201) }
]) {
    test(`The user list rejects ${JSON.stringify(query).slice(0, 40)}`, () => {
        assert.equal(adminUsersQuerySchema.safeParse(query).success, false)
    })
}
