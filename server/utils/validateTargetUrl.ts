import ipaddr from 'ipaddr.js'
import { resolveHostname } from './resolveHostname.ts'
import { isAllowedAddress, isAllowedOwnHost, isPublicAddress } from './targetAddress.ts'

type AddressCheck = (address: string) => boolean

const isAllowedNow: AddressCheck = address => isAllowedAddress(address)

const getHostname = (target: URL) => target.hostname.replace(/^\[|\]$/g, '')

// Everything that can be decided without a DNS lookup, so it can also run on save
export function getTargetUrlProblem(target: URL, isAllowed = isAllowedNow): string | null {
    if (!['http:', 'https:'].includes(target.protocol)) {
        return 'Invalid URL protocol'
    }

    if (
        target.port &&
        !['80', '443'].includes(target.port)
    ) {
        return 'URL port is not allowed'
    }

    if (target.username || target.password) {
        return 'URL credentials are not allowed'
    }

    const hostname = getHostname(target)

    if (
        /(^|\.)localhost\.?$/.test(hostname) ||
        (ipaddr.isValid(hostname) && !isAllowed(hostname))
    ) {
        return 'IP address is not allowed'
    }

    return null
}

// An endpoint saved before these rules existed must stay editable, so an unchanged URL passes
export const getChangedUrlProblem = (url: string, storedUrl: string | undefined) =>
    url === storedUrl ? null : getTargetUrlProblem(new URL(url))

export async function validateTargetUrl(
    url: string,
    signal: AbortSignal,
    resolve: typeof resolveHostname = resolveHostname,
    isAllowed = isAllowedNow,
    allowOwnHosts = false
) {
    const target = new URL(url)
    const problem = getTargetUrlProblem(target, isAllowed)

    if (problem) {
        throw new Error(problem)
    }

    const addresses = await resolve(getHostname(target), signal)

    if (!addresses.length) {
        throw new Error('Hostname could not be resolved')
    }

    const isAllowedAnswer = allowOwnHosts && isAllowedOwnHost(target.hostname) ? isPublicAddress : isAllowed

    for (const { address } of addresses) {
        if (!isAllowedAnswer(address)) {
            throw new Error('IP address is not allowed')
        }
    }

    return { target, addresses }
}
