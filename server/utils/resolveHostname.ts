import dns from 'node:dns/promises'
import { isIP } from 'node:net'

export interface ResolvedAddress {
    address: string
    family: number
}

// c-ares doubles the timeout for the second try
const DNS_TIMEOUT_MS = 2000
const DNS_TRIES = 2
// Some nameservers never answer for IPv6. The shortest check timeout is 1 second, so this stays well below it.
const SECOND_FAMILY_WAIT_MS = 500

const isUnreachable = (result: PromiseSettledResult<unknown>) =>
    result.status === 'rejected' && result.reason?.code === 'ECONNREFUSED'

// dns.lookup runs in the small libuv thread pool, where a few slow names would hold up every
// other check. A Resolver sends its queries itself.
export async function resolveHostname(
    hostname: string,
    signal: AbortSignal,
    servers?: string[]
): Promise<ResolvedAddress[]> {
    const literalFamily = isIP(hostname)

    if (literalFamily) return [{ address: hostname, family: literalFamily }]

    signal.throwIfAborted()

    const resolver = new dns.Resolver({ timeout: DNS_TIMEOUT_MS, tries: DNS_TRIES })

    if (servers) resolver.setServers(servers)

    const cancel = () => resolver.cancel()

    signal.addEventListener('abort', cancel, { once: true })

    let timer: NodeJS.Timeout | undefined

    const limitOtherFamily = (addresses: string[]) => {
        if (addresses.length) timer ??= setTimeout(cancel, SECOND_FAMILY_WAIT_MS)

        return addresses
    }

    const results = await Promise.allSettled([
        resolver.resolve4(hostname).then(limitOtherFamily),
        resolver.resolve6(hostname).then(limitOtherFamily)
    ])

    clearTimeout(timer)
    signal.removeEventListener('abort', cancel)
    signal.throwIfAborted()

    const [ipv4, ipv6] = results.map(result => result.status === 'fulfilled' ? result.value : [])
    const addresses = [
        ...ipv4!.map(address => ({ address, family: 4 })),
        ...ipv6!.map(address => ({ address, family: 6 }))
    ]

    if (addresses.length) return addresses

    if (!resolver.getServers().length || results.some(isUnreachable)) {
        return (await dns.lookup(hostname, { all: true })).sort((a, b) => a.family - b.family)
    }

    throw new Error('Hostname could not be resolved')
}
