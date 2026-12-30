import test from 'node:test'
import assert from 'node:assert/strict'
import { getMonitoringRole } from '../server/utils/monitoringRole.ts'

test('A missing or empty role means all', () => {
    assert.equal(getMonitoringRole(undefined), 'all')
    assert.equal(getMonitoringRole(''), 'all')
})

test('Known roles are accepted', () => {
    for (const role of ['all', 'web', 'worker']) {
        assert.equal(getMonitoringRole(role), role)
    }
})

test('An unknown role is refused', () => {
    assert.throws(() => getMonitoringRole('Workers'), /MONITORING_ROLE must be all, web or worker/)
})
