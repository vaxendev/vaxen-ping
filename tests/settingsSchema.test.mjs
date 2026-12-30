import test from 'node:test'
import assert from 'node:assert/strict'
import { settingsPatchSchema, settingsSchema, webhookTestSchema } from '../shared/schemas/settings.ts'
import { defaultSettings } from '../shared/utils/settings.ts'

const parse = overrides => settingsSchema.safeParse({ ...defaultSettings, ...overrides })

test('The defaults are valid', () => {
    assert.deepEqual(settingsSchema.parse(defaultSettings), defaultSettings)
})

test('An enabled webhook needs a URL', () => {
    const result = parse({ webhookEnabled: true })

    assert.deepEqual(result.error.issues.map(({ path }) => path), [['webhookUrl']])
    assert.ok(parse({ webhookEnabled: true, webhookUrl: 'https://example.com/hook' }).success)
})

test('The webhook URL must use https and an empty one becomes null', () => {
    assert.ok(!parse({ webhookUrl: 'http://example.com' }).success)
    assert.ok(!parse({ webhookUrl: 'example' }).success)
    assert.ok(!parse({ webhookUrl: `https://example.com/${'a'.repeat(2048)}` }).success)
    assert.equal(parse({ webhookUrl: '  ' }).data.webhookUrl, null)
    assert.equal(parse({ webhookUrl: ' https://example.com/hook ' }).data.webhookUrl, 'https://example.com/hook')
})

test('Numbers outside the limits are refused', () => {
    for (const [key, values] of Object.entries({
        defaultInterval: [4, 86401, 5.5],
        defaultTimeout: [999, 30001],
        logRetentionDays: [0, 31],
        slowThresholdMs: [0, 30001]
    })) {
        for (const value of values) assert.ok(!parse({ [key]: value }).success, `${key} ${value}`)
    }
})

test('A patch may be empty but has no unknown keys', () => {
    assert.deepEqual(settingsPatchSchema.parse({}), {})
    assert.ok(!settingsPatchSchema.safeParse({ userId: 'x' }).success)
    assert.deepEqual(settingsPatchSchema.parse({ webhookEnabled: true }), { webhookEnabled: true })
})

test('A test needs a URL', () => {
    assert.equal(webhookTestSchema.parse({ url: ' https://example.com/hook ' }).url, 'https://example.com/hook')
    for (const url of ['', null, undefined, 'http://example.com']) {
        assert.ok(!webhookTestSchema.safeParse({ url }).success)
    }
})
