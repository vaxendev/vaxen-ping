export type DisplayStatus = 'ONLINE' | 'OFFLINE' | 'PENDING' | 'PAUSED'

export function getDisplayStatus(endpoint: { status: string, isPaused?: boolean }): DisplayStatus {
    if (endpoint.isPaused) return 'PAUSED'
    if (endpoint.status === 'ONLINE' || endpoint.status === 'OFFLINE') return endpoint.status

    return 'PENDING'
}
