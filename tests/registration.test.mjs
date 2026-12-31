import test from 'node:test'
import assert from 'node:assert/strict'
import { isRegistrationEnabled } from '../shared/utils/registration.ts'

globalThis.defineNuxtConfig = config => config

const { default: nuxtConfig } = await import('../nuxt.config.ts')

test('Registration is open when the setting is not set', () => {
    assert.equal(isRegistrationEnabled(nuxtConfig.runtimeConfig?.public?.registrationEnabled), true)
})

test('Registration is open when the setting is true', () => {
    assert.equal(isRegistrationEnabled(true), true)
})

test('Every other value closes registration', () => {
    for (const value of [false, 0, 1, 'no', '', 'ture', null, undefined]) {
        assert.equal(isRegistrationEnabled(value), false, `value: ${JSON.stringify(value)}`)
    }
})
