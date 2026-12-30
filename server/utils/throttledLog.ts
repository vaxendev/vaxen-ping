export function createThrottledLog(
    intervalMs = 60_000,
    log: (message: string) => void = console.error,
    now: () => number = Date.now
): (message: string) => void {
    let lastLogAt = -Infinity

    return (message) => {
        if (now() - lastLogAt < intervalMs) return

        lastLogAt = now()
        log(message)
    }
}
