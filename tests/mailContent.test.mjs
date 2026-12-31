import test from 'node:test'
import assert from 'node:assert/strict'
import { buildMail, getMailConfig, getMailLink } from '../server/utils/mailContent.ts'

const env = { SMTP_URL: 'smtp://localhost:587', MAIL_FROM: 'Monitor <m@m.example>', APP_URL: 'https://m.example/' }

test('Mail needs all three settings', () => {
    for (const key of Object.keys(env)) {
        assert.equal(getMailConfig({ ...env, [key]: undefined }), null)
        assert.equal(getMailConfig({ ...env, [key]: '' }), null)
    }
})

test('The app address loses its trailing slash', () => {
    assert.deepEqual(getMailConfig(env), {
        smtpUrl: env.SMTP_URL,
        from: env.MAIL_FROM,
        appUrl: 'https://m.example'
    })
})

test('The token is in the fragment of the link', () => {
    assert.equal(getMailLink('PASSWORD_RESET', 'https://m.example', 'abc'), 'https://m.example/reset-password#token=abc')
    assert.equal(getMailLink('EMAIL_VERIFICATION', 'https://m.example', 'abc'), 'https://m.example/verify-email#token=abc')
})

test('The reset mail has the link and its lifetime, and escapes the username', () => {
    const link = 'https://m.example/reset-password#token=abc'
    const mail = buildMail('PASSWORD_RESET', { username: '<b>x', link })

    assert.ok(mail.subject)
    assert.ok(mail.text.includes(link))
    assert.ok(mail.text.includes('30 minutes'))
    assert.ok(mail.html.includes(link))
    assert.ok(mail.html.includes('&lt;b&gt;x'))
    assert.ok(!mail.html.includes('<b>x'))
})

test('The verification mail names 24 hours', () => {
    const link = 'https://m.example/verify-email#token=abc'
    const mail = buildMail('EMAIL_VERIFICATION', { username: 'x', link })

    assert.ok(mail.text.includes(link))
    assert.ok(mail.text.includes('24 hours'))
})

test('The mails name the product', () => {
    const input = { username: 'x', link: 'https://m.example/#token=abc' }
    const reset = buildMail('PASSWORD_RESET', input)
    const verification = buildMail('EMAIL_VERIFICATION', input)

    assert.equal(reset.subject, 'Reset your VaxenPing password')
    assert.equal(verification.subject, 'Verify your email address for VaxenPing')
    assert.doesNotMatch(reset.text, /API Monitor/)
    assert.doesNotMatch(verification.text, /API Monitor/)
})
