import type { HttpMethod } from '../generated/prisma/client'

interface CheckTarget {
    url: string
    method: HttpMethod
    expectedStatus: string
}

export function getCheckGuard({ id, url, method, expectedStatus }: CheckTarget & { id: string }) {
    return { id, url, method, expectedStatus }
}

export function shouldResetCheck(stored: CheckTarget, body: Partial<CheckTarget>): boolean {
    return (['url', 'method', 'expectedStatus'] as const)
        .some(key => body[key] !== undefined && body[key] !== stored[key])
}
