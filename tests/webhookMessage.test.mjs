import test from 'node:test'
import assert from 'node:assert/strict'
import { buildWebhookMessage, getWebhookProvider } from '../server/utils/webhookMessage.ts'

const sentAt = new Date('2026-12-30T10:00:01.000Z')

const payload = (endpoint = {}, check = {}) => ({
    endpoint: { id: 'e1', name: 'Production API', url: 'https://api.example.com/health', method: 'GET', ...endpoint },
    check: {
        status: 'OFFLINE',
        previousStatus: 'ONLINE',
        statusCode: 503,
        responseTime: 120,
        error: 'The server answered with HTTP 503',
        checkedAt: '2026-12-30T10:00:00.000Z',
        ...check
    }
})

const slackTexts = message => message.blocks.flatMap(block => [block.text, ...(block.fields ?? [])])
    .filter(Boolean).map(({ text }) => text)

test('The provider comes from the host and path', () => {
    for (const [url, provider] of [
        ['https://discord.com/api/webhooks/1/a', 'discord'],
        ['https://ptb.discord.com/api/webhooks/1/a', 'discord'],
        ['https://canary.discordapp.com/api/webhooks/1/a', 'discord'],
        ['https://discord.com/other', 'generic'],
        ['https://discord.com.evil.example/api/webhooks/1/a', 'generic'],
        ['https://hooks.slack.com/services/x', 'slack'],
        ['https://hooks.slack.com.evil.example/services/x', 'generic']
    ]) {
        assert.equal(getWebhookProvider(url), provider, url)
    }
})

test('Discord gets one embed per event with mentions off', () => {
    for (const [event, title, color] of [
        ['ENDPOINT_OFFLINE', 'Production API is down', 0xef4444],
        ['ENDPOINT_RECOVERED', 'Production API is back up', 0x22c55e],
        ['ENDPOINT_SLOW', 'Production API is slow', 0xeab308]
    ]) {
        const message = buildWebhookMessage('discord', event, payload(), sentAt)

        assert.equal(message.embeds.length, 1)
        assert.equal(message.embeds[0].title, title)
        assert.equal(message.embeds[0].color, color)
        assert.equal(message.embeds[0].timestamp, '2026-12-30T10:00:00.000Z')
        assert.deepEqual(message.allowed_mentions, { parse: [] })
    }
})

test('Discord fields leave out what is unknown', () => {
    const { embeds: [embed] } = buildWebhookMessage('discord', 'ENDPOINT_OFFLINE', payload({}, {
        statusCode: null, responseTime: null, error: 'The request timed out'
    }), sentAt)

    assert.deepEqual(embed.fields, [{ name: 'Reason', value: 'The request timed out', inline: true }])
})

test('The downtime is shown when it is known', () => {
    const fields = check => buildWebhookMessage('discord', 'ENDPOINT_RECOVERED', payload({}, check), sentAt).embeds[0].fields
    const downtime = downtimeMs => fields({ downtimeMs }).find(({ name }) => name === 'Downtime')

    assert.deepEqual(downtime(3_720_000), { name: 'Downtime', value: '1 h 2 min', inline: true })
    assert.equal(downtime(45_000).value, '45 s')
    assert.equal(downtime(3_600_000).value, '1 h')
    assert.equal(downtime(90_061_000).value, '1 d 1 h')
    assert.equal(downtime(0).value, '0 s')
    assert.equal(fields({}).some(({ name }) => name === 'Downtime'), false)
})

test('Slack gets escaped text and blocks', () => {
    const message = buildWebhookMessage('slack', 'ENDPOINT_OFFLINE', payload({ name: 'A <b> & c' }), sentAt)

    assert.match(message.text, /A &lt;b&gt; &amp; c is down/)
    assert.ok(slackTexts(message).some(text => text.includes('A &lt;b&gt; &amp; c')))
    assert.doesNotMatch(JSON.stringify(message), /<b>/)
})

test('Slack text is never cut through an entity or an emoji', () => {
    for (let length = 130; length < 150; length++) {
        for (const tail of ['&', '\u{1F600}']) {
            const name = 'a'.repeat(length) + tail.repeat(30)
            const header = buildWebhookMessage('slack', 'ENDPOINT_OFFLINE', payload({ name }), sentAt).blocks[0].text.text

            assert.ok(header.length <= 150)
            assert.doesNotMatch(header.replaceAll('&amp;', ''), /&/)
            assert.ok(header.isWellFormed())
        }
    }
})

test('Other receivers get the documented body', () => {
    const { endpoint, check } = payload()

    assert.deepEqual(buildWebhookMessage('generic', 'ENDPOINT_OFFLINE', { endpoint, check }, sentAt), {
        event: 'endpoint.offline', endpoint, check, sentAt: '2026-12-30T10:00:01.000Z'
    })
    assert.equal(buildWebhookMessage('generic', 'ENDPOINT_RECOVERED', payload(), sentAt).event, 'endpoint.recovered')
    assert.equal(buildWebhookMessage('generic', 'ENDPOINT_SLOW', payload(), sentAt).event, 'endpoint.slow')
})

test('The test message works without an endpoint', () => {
    assert.deepEqual(buildWebhookMessage('generic', 'TEST', null, sentAt), {
        event: 'test', endpoint: null, check: null, sentAt: '2026-12-30T10:00:01.000Z'
    })
    assert.equal(buildWebhookMessage('discord', 'TEST', null, sentAt).embeds[0].title, 'VaxenPing test message')
    assert.equal(buildWebhookMessage('slack', 'TEST', null, sentAt).text, 'VaxenPing test message')
})

test('Markup and very long values stay within the limits of Discord and Slack', () => {
    for (const name of ['@everyone **x**', '<!channel> '.repeat(100)]) {
        const long = payload({ name, url: `https://example.com/${'&'.repeat(5000)}` }, { error: 'x'.repeat(5000) })
        const discord = buildWebhookMessage('discord', 'ENDPOINT_OFFLINE', long, sentAt)
        const [embed] = discord.embeds

        assert.deepEqual(discord.allowed_mentions, { parse: [] })
        assert.ok(embed.title.length <= 256)
        assert.ok(embed.description.length <= 4096)
        assert.ok((embed.url ?? '').length <= 2048)
        assert.ok(embed.fields.every(({ value }) => value.length <= 1024))
        assert.ok(embed.title.length + embed.description.length
            + embed.fields.reduce((sum, field) => sum + field.name.length + field.value.length, 0) <= 6000)

        const slack = buildWebhookMessage('slack', 'ENDPOINT_OFFLINE', long, sentAt)

        assert.doesNotMatch(JSON.stringify(slack), /<!/)
        for (const block of slack.blocks) {
            if (block.text) assert.ok(block.text.text.length <= (block.type === 'header' ? 150 : 3000))
            for (const field of block.fields ?? []) assert.ok(field.text.length <= 2000)
        }
    }
})

test('Discord and Slack get the percent-encoded address', () => {
    const spaced = payload({ url: 'https://example.com/a b?q=ü' })
    const encoded = 'https://example.com/a%20b?q=%C3%BC'
    const [embed] = buildWebhookMessage('discord', 'ENDPOINT_OFFLINE', spaced, sentAt).embeds

    assert.equal(embed.url, encoded)
    assert.equal(embed.description, `GET ${encoded}`)
    assert.ok(slackTexts(buildWebhookMessage('slack', 'ENDPOINT_OFFLINE', spaced, sentAt)).includes(`GET ${encoded}`))
})

test('The Discord address limit counts the encoded characters', () => {
    const long = payload({ url: `https://example.com/${' '.repeat(1000)}x` })

    assert.equal(buildWebhookMessage('discord', 'ENDPOINT_OFFLINE', long, sentAt).embeds[0].url, undefined)
})

test('Only Discord messages carry the name of the sender', () => {
    for (const [event, body] of [
        ['ENDPOINT_OFFLINE', payload()],
        ['ENDPOINT_RECOVERED', payload()],
        ['ENDPOINT_SLOW', payload()],
        ['TEST', null]
    ]) {
        assert.equal(buildWebhookMessage('discord', event, body, sentAt).username, 'VaxenPing', event)
        assert.equal('username' in buildWebhookMessage('slack', event, body, sentAt), false, event)
        assert.equal('username' in buildWebhookMessage('generic', event, body, sentAt), false, event)
    }
})
