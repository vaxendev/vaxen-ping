import test from 'node:test'
import assert from 'node:assert/strict'
import {
    foldDay,
    foldUptime24h,
    foldUptimeHistory,
    getSeriesBucketMs
} from '../server/utils/logAggregates.ts'

test('Bucket is range / 120 when the data fills the range', () => {
    assert.equal(getSeriesBucketMs(1_800_000, 1_800_000), 15_000)
    assert.equal(getSeriesBucketMs(604_800_000, 604_800_000), 5_040_000)
})

test('Two checks 30 seconds apart land in different buckets', () => {
    const width = getSeriesBucketMs(86_400_000, 30_000)
    assert.ok(width < 30_000)
    assert.ok(30_000 / width <= 120)
})

test('Bucket is never below 1 ms', () => {
    assert.equal(getSeriesBucketMs(1_800_000, 0), 1)
})

test('foldDay builds 24 blocks and counts a check at now without a block', () => {
    const day = foldDay([
        { hour: 0, online: 2, offline: 0 },
        { hour: 5, online: 1, offline: 1 },
        { hour: 24, online: 1, offline: 0 }
    ])
    assert.equal(day.blocks.length, 24)
    assert.equal(day.blocks[0], 'online')
    assert.equal(day.blocks[5], 'offline')
    assert.equal(day.blocks[23], 'unknown')
    assert.deepEqual([day.online, day.total], [4, 5])
})

test('foldUptimeHistory folds 720 hours into the three ranges', () => {
    const end = 720 * 3_600_000
    const [day, week, month] = foldUptimeHistory([
        { hour: 0, online: 1, offline: 0, pending: 0 },
        { hour: 552, online: 1, offline: 0, pending: 0 },
        { hour: 719, online: 3, offline: 1, pending: 1 }
    ], end)
    assert.deepEqual([day.hours, day.blocks.length, day.online, day.total], [24, 24, 3, 5])
    assert.deepEqual([week.hours, week.blocks.length, week.online, week.total], [168, 84, 4, 6])
    assert.deepEqual([month.hours, month.blocks.length, month.online, month.total], [720, 60, 5, 7])
    assert.deepEqual(week.blocks[0], { start: 552 * 3_600_000, end: 554 * 3_600_000, online: 1, offline: 0 })
    assert.deepEqual(month.blocks[59], { start: 708 * 3_600_000, end, online: 3, offline: 2 })
})

test('foldUptime24h leaves pending checks out', () => {
    assert.deepEqual(foldUptime24h([
        { hour: 695, online: 9, offline: 9, pending: 0 },
        { hour: 696, online: 1, offline: 0, pending: 4 },
        { hour: 719, online: 1, offline: 1, pending: 0 }
    ]), { online: 2, total: 3 })
})
