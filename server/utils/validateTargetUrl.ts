import { lookup } from 'node:dns/promises'
import ipaddr from 'ipaddr.js'

export async function validateTargetUrl(url: string) {
    const target = new URL(url)

    if (!['http:', 'https:'].includes(target.protocol)) {
        throw new Error('Invalid URL protocol')
    }

    if (
        target.port &&
        !['80', '443'].includes(target.port)
    ) {
        throw new Error('URL port is not allowed')
    }

    if (target.username || target.password) {
        throw new Error('URL credentials are not allowed')
    }

    const hostname = target.hostname.replace(/^\[|\]$/g, '')

    const addresses = await lookup(hostname, {
        all: true
    })

    if (!addresses.length) {
        throw new Error('Hostname could not be resolved')
    }

    for (const { address } of addresses) {
        const ip = ipaddr.process(address)

        if (ip.range() !== 'unicast') {
            throw new Error('IP address is not allowed')
        }
    }

    return { target, addresses }
}