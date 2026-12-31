import type { CheckTarget } from '../services/checkLease'

export function shouldResetCheck(stored: CheckTarget, body: Partial<CheckTarget>): boolean {
    return (['url', 'method', 'expectedStatus'] as const)
        .some(key => body[key] !== undefined && body[key] !== stored[key])
}
