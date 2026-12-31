import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('The queue names stay, so that waiting jobs are found after an update', async () => {
    const monitoring = await readFile(new URL('../server/queues/monitoringQueue.ts', import.meta.url), 'utf8')
    const notifications = await readFile(new URL('../server/queues/notificationsQueue.ts', import.meta.url), 'utf8')

    assert.ok(monitoring.includes("'api-monitor-checks'"))
    assert.ok(notifications.includes("'api-monitor-webhooks'"))
    assert.ok(notifications.includes("'api-monitor-notifications'"))
})
