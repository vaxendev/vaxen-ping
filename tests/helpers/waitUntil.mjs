import { setTimeout as sleep } from 'node:timers/promises'

export async function waitUntil(condition, timeoutMs = 5000) {
    const end = Date.now() + timeoutMs

    while (!condition()) {
        if (Date.now() > end) throw new Error('The condition was not met in time')

        await sleep(2)
    }
}
