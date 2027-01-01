import { isIP } from 'node:net'
import os from 'node:os'
import ipaddr from 'ipaddr.js'

type Address = ipaddr.IPv4 | ipaddr.IPv6
type Range = [Address, number]

const OWN_ADDRESSES_TTL_MS = 5000

const hostNamePattern = /^([a-z\d]([a-z\d-]{0,61}[a-z\d])?\.)+[a-z]([a-z\d-]{0,61}[a-z\d])?$/

const alwaysBlocked: Range[] = [
    ipaddr.parseCIDR('168.63.129.16/32'),
    ipaddr.parseCIDR('::/96')
]

let cached = { addresses: [] as string[], expiresAt: 0 }

function readInterfaces() {
    try {
        return os.networkInterfaces()
    } catch (cause) {
        throw new Error('Could not read the network interfaces of this machine', { cause })
    }
}

export function getOwnAddresses(): string[] {
    const now = performance.now()

    if (now >= cached.expiresAt) {
        cached = {
            addresses: Object.values(readInterfaces()).flatMap(entries => entries ?? []).map(entry => entry.address),
            expiresAt: now + OWN_ADDRESSES_TTL_MS
        }
    }

    return cached.addresses
}

const toRange = (address: Address): Range => [address, address.toByteArray().length * 8]

function parseRange(entry: string): Range | null {
    const [address = ''] = entry.split('/')

    if (!isIP(address) || address.includes('%') || (entry !== address && !ipaddr.isValidCIDR(entry))) return null

    const [parsed, prefix] = entry === address
        ? toRange(ipaddr.parse(entry))
        : ipaddr.parseCIDR(entry)

    if (!(parsed instanceof ipaddr.IPv6) || !parsed.isIPv4MappedAddress()) return [parsed, prefix]

    return prefix < 96 ? null : [parsed.toIPv4Address(), prefix - 96]
}

export function parseBlockedTargets(value: string | undefined): Range[] {
    if (!value?.trim()) return []

    return value.split(',').map((part) => {
        const entry = part.trim()
        const range = parseRange(entry)

        if (!range) {
            throw new Error(`BLOCKED_TARGET_IPS has an invalid address or range: "${entry}"`)
        }

        return range
    })
}

export function parseAllowedOwnHosts(value: string | undefined): string[] {
    if (!value?.trim()) return []

    return value.split(',').map((part) => {
        const entry = part.trim()
        const host = entry.toLowerCase()

        if (!hostNamePattern.test(host)) {
            throw new Error(`ALLOWED_OWN_HOSTS has an invalid host name: "${entry}"`)
        }

        return host
    })
}

export const isAllowedOwnHost = (hostname: string) =>
    parseAllowedOwnHosts(process.env.ALLOWED_OWN_HOSTS).includes(hostname)

const isInRange = (address: Address, [range, prefix]: Range) =>
    address.kind() === range.kind() && address.match(range, prefix)

export function isPublicAddress(address: string): boolean {
    const target = ipaddr.process(address)

    return target.range() === 'unicast' && !alwaysBlocked.some(range => isInRange(target, range))
}

export function isAllowedAddress(
    address: string,
    ownAddresses = getOwnAddresses(),
    blockedTargets = process.env.BLOCKED_TARGET_IPS
): boolean {
    if (!isPublicAddress(address)) return false

    const target = ipaddr.process(address)

    return ![
        ...ownAddresses.map(own => toRange(ipaddr.process(own))),
        ...parseBlockedTargets(blockedTargets)
    ].some(range => isInRange(target, range))
}
