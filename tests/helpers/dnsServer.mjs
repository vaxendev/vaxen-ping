import { createSocket } from 'node:dgram'
import { once } from 'node:events'
import ipaddr from 'ipaddr.js'

const types = { 1: 'A', 28: 'AAAA' }
const NXDOMAIN = 3

// Records look like { 'name.test': { A: ['93.184.215.14'], AAAA: [], delayMs: { AAAA: 200 } } }.
// Queries for a type that is null get no answer, and without records the server stays silent.
export async function startDnsServer(t, records) {
    const socket = createSocket('udp4')
    let queries = 0

    socket.on('message', (query, client) => {
        queries++
        if (!records) return

        const labels = []
        let offset = 12

        while (query[offset]) {
            labels.push(query.toString('latin1', offset + 1, offset + 1 + query[offset]))
            offset += query[offset] + 1
        }

        const type = query.readUInt16BE(offset + 1)
        const record = records[labels.join('.').toLowerCase()]

        if (record?.[types[type]] === null) return

        const answers = (record?.[types[type]] ?? []).map((address) => {
            const bytes = Buffer.from(ipaddr.parse(address).toByteArray())
            const answer = Buffer.alloc(12)

            answer.writeUInt16BE(0xC00C, 0)
            answer.writeUInt16BE(type, 2)
            answer.writeUInt16BE(1, 4)
            answer.writeUInt32BE(60, 6)
            answer.writeUInt16BE(bytes.length, 10)

            return Buffer.concat([answer, bytes])
        })
        const header = Buffer.alloc(12)

        query.copy(header, 0, 0, 2)
        header.writeUInt16BE(0x8180 | (record ? 0 : NXDOMAIN), 2)
        header.writeUInt16BE(1, 4)
        header.writeUInt16BE(answers.length, 6)

        const response = Buffer.concat([header, query.subarray(12, offset + 5), ...answers])

        setTimeout(() => socket.send(response, client.port, client.address), record?.delayMs?.[types[type]] ?? 0)
    })

    socket.bind(0, '127.0.0.1')
    await once(socket, 'listening')
    t?.after(() => socket.close())

    return {
        address: `127.0.0.1:${socket.address().port}`,
        close: () => socket.close(),
        get queries() { return queries }
    }
}
