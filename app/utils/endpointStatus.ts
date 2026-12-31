export type DisplayStatus = 'ONLINE' | 'OFFLINE' | 'PENDING' | 'PAUSED'

export function getDisplayStatus(endpoint: { status: string, isPaused?: boolean }): DisplayStatus {
    if (endpoint.isPaused) return 'PAUSED'
    if (endpoint.status === 'ONLINE' || endpoint.status === 'OFFLINE') return endpoint.status

    return 'PENDING'
}

// Until the next check, the latest log entry of an edited endpoint belongs to its old target
export const getLatestCheck = <T>(status: string, latest: T | null | undefined): T | null =>
    status === 'PENDING' ? null : latest ?? null

export function getNoChartReason(status: DisplayStatus, statusCode: number | null) {
    if (status === 'PAUSED') return 'Not checked while paused'
    if (status === 'PENDING') return 'Waiting for check'

    return statusCode === null ? 'No response' : `HTTP ${statusCode}`
}

export function getUptimeColor({ online, total }: { online: number, total: number }) {
    if (!total) return 'text-muted'
    if (online / total >= 0.99) return 'text-green-500'

    return online / total >= 0.9 ? 'text-yellow-500' : 'text-red-500'
}
