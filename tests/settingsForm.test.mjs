import assert from 'node:assert/strict'
import test from 'node:test'
import { getChangedSettings, getRemainingEdits, getSettingsErrors, resetValues, setEdit } from '../app/utils/settingsForm.ts'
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

test('a value set back to the saved one is no longer an edit', () => {
    const edits = setEdit({ slowThresholdMs: 2000 }, saved, 'slowThresholdMs', 1000, false)

    assert.deepEqual(edits, {})
})

test('a value set back to the old one during a save is kept', () => {
    const submitted = { slowThresholdMs: 2000 }
    const edits = setEdit(submitted, saved, 'slowThresholdMs', 1000, true)

    assert.deepEqual(getRemainingEdits(edits, submitted, { ...saved, ...submitted }), { slowThresholdMs: 1000 })
})

test('saved edits are dropped and later ones stay', () => {
    const submitted = { webhookUrl: ' https://a.b ', slowThresholdMs: 2000 }
    const edits = { ...submitted, slowThresholdMs: 3000, notifySlow: false }

    assert.deepEqual(
        getRemainingEdits(edits, submitted, { ...saved, webhookUrl: 'https://a.b', slowThresholdMs: 2000 }),
        { slowThresholdMs: 3000 }
    )
})

test('a reset keeps the webhook address and its switch', () => {
    const form = { ...saved, webhookEnabled: true, webhookUrl: 'https://a.b', defaultInterval: 300, notifyOffline: false }

    assert.deepEqual({ ...form, ...resetValues }, { ...saved, webhookEnabled: true, webhookUrl: 'https://a.b' })
})
