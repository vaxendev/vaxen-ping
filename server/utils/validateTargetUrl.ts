import ipaddr from 'ipaddr.js'
import { resolveHostname } from './resolveHostname.ts'

const isPublicAddress = (address: string) =>
    ipaddr.process(address).range() === 'unicast'

const getHostname = (target: URL) => target.hostname.replace(/^\[|\]$/g, '')

// Everything that can be decided without a DNS lookup, so it can also run on save
export function getTargetUrlProblem(target: URL): string | null {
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
        (ipaddr.isValid(hostname) && !isPublicAddress(hostname))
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
    resolve: typeof resolveHostname = resolveHostname
) {
    const target = new URL(url)
    const problem = getTargetUrlProblem(target)

    if (problem) {
        throw new Error(problem)
    }

    const addresses = await resolve(getHostname(target), signal)

    if (!addresses.length) {
        throw new Error('Hostname could not be resolved')
    }

    for (const { address } of addresses) {
        if (!isPublicAddress(address)) {
            throw new Error('IP address is not allowed')
        }
    }

    return { target, addresses }
}
