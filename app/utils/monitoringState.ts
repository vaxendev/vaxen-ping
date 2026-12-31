type MonitoredEndpoint = {
    isPaused: boolean
    interval: number
    lastCheckAt: string | null
    updatedAt: string
}

const GRACE_MS = 60_000

export function getMonitoringState(
    endpoints: MonitoredEndpoint[],
    fetchedAt: number,
    hasFailed = false
): 'unreachable' | 'empty' | 'paused' | 'delayed' | 'active' {
    if (hasFailed) return 'unreachable'
    if (!endpoints.length) return 'empty'

    const active = endpoints.filter(endpoint => !endpoint.isPaused)

    if (!active.length) return 'paused'

    const isDelayed = active.some(({ interval, lastCheckAt, updatedAt }) => {
        // After a pause the last check is old, but the endpoint has only just become due
        const since = Math.max(Date.parse(lastCheckAt ?? updatedAt), Date.parse(updatedAt))

        return fetchedAt - since > interval * 1000 + GRACE_MS
    })

    return isDelayed ? 'delayed' : 'active'
}
