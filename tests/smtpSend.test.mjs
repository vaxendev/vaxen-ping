import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import net from 'node:net'
import { sendSmtpMail } from '../server/utils/smtpSend.ts'

const message = {
    from: 'Monitor <monitor@example.com>',
    to: 'user@example.com',
    subject: 'Subject',
    text: 'Text of the mail'
}

async function startSmtpServer(t, onConnection) {
    const server = net.createServer((socket) => {
        socket.on('error', () => {})
        onConnection(socket)
    })

    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => server.close())

    return `smtp://127.0.0.1:${server.address().port}`
}

test('A mail is sent', async (t) => {
    const commands = []
    const content = []
    const url = await startSmtpServer(t, (socket) => {
        let buffer = ''
        let isContent = false

        const answer = (line) => {
            if (isContent) {
                if (line !== '.') return content.push(line)
                isContent = false
                return socket.write('250 OK\r\n')
            }

            commands.push(line)
            if (line === 'QUIT') return socket.end('221 Bye\r\n')
            isContent = line === 'DATA'
            socket.write(isContent ? '354 Go on\r\n' : '250 OK\r\n')
        }

        socket.write('220 Ready\r\n')
        socket.on('data', (data) => {
            const lines = `${buffer}${data}`.split('\r\n')

            buffer = lines.pop()
            lines.forEach(answer)
        })
    })

    await sendSmtpMail(url, message)

    assert.ok(commands.some(line => line.startsWith('MAIL FROM:<monitor@example.com>')))
    assert.ok(commands.some(line => line.startsWith('RCPT TO:<user@example.com>')))
    assert.ok(content.includes('Subject: Subject'))
    assert.ok(content.includes('Text of the mail'))
})

test('A server that answers one line at a time is given up', async (t) => {
    const closed = Promise.withResolvers()
    const url = await startSmtpServer(t, (socket) => {
        const timer = setInterval(() => socket.write('220-wait\r\n'), 50)

        socket.on('data', () => {})
        socket.on('close', () => {
            clearInterval(timer)
            closed.resolve()
        })
    })
    const startedAt = performance.now()

    await assert.rejects(sendSmtpMail(url, message, 300), { code: 'EABORT' })
    assert.ok(performance.now() - startedAt < 1000)
    await closed.promise
})
