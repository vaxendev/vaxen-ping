import assert from 'node:assert/strict'
import test from 'node:test'
import { getChangedSettings, getSettingsErrors } from '../app/utils/settingsForm.ts'
import { defaultSettings } from '../shared/utils/settings.ts'

const saved = { ...defaultSettings }

test('equal settings have no changes', () => {
    assert.deepEqual(getChangedSettings(saved, { ...saved }), {})
})

test('only the changed key is returned', () => {
    assert.deepEqual(getChangedSettings(saved, { ...saved, slowThresholdMs: 2000 }), { slowThresholdMs: 2000 })
})

test('an empty webhook URL equals no webhook URL', () => {
    assert.deepEqual(getChangedSettings(saved, { ...saved, webhookUrl: '' }), {})
    assert.deepEqual(getChangedSettings(saved, { ...saved, webhookUrl: '  ' }), {})
    assert.deepEqual(getChangedSettings({ ...saved, webhookUrl: '' }, saved), {})
})

test('a removed webhook URL is sent as null', () => {
    assert.deepEqual(
        getChangedSettings({ ...saved, webhookUrl: 'https://a.b' }, { ...saved, webhookUrl: '' }),
        { webhookUrl: null }
    )
})

test('the webhook URL is trimmed', () => {
    assert.deepEqual(getChangedSettings(saved, { ...saved, webhookUrl: ' https://a.b ' }), { webhookUrl: 'https://a.b' })
    assert.deepEqual(
        getChangedSettings({ ...saved, webhookUrl: 'https://a.b' }, { ...saved, webhookUrl: 'https://a.b ' }),
        {}
    )
})

test('valid settings have no errors', () => {
    assert.deepEqual(getSettingsErrors(saved), {})
})

test('an enabled webhook needs a URL', () => {
    assert.deepEqual(getSettingsErrors({ ...saved, webhookEnabled: true }), { webhookUrl: 'Enter a webhook URL' })
})

test('a webhook URL must use https', () => {
    assert.deepEqual(
        getSettingsErrors({ ...saved, webhookUrl: 'http://a.b' }),
        { webhookUrl: 'Enter a URL that starts with https://' }
    )
})

test('an invalid threshold gives a readable message', () => {
    for (const slowThresholdMs of ['', 0, 1.5, 30001]) {
        assert.deepEqual(
            getSettingsErrors({ ...saved, slowThresholdMs }),
            { slowThresholdMs: 'Enter a whole number from 1 to 30000' }
        )
    }
})
