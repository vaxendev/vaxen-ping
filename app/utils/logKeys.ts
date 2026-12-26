export const getLogKeys = (userId?: string, endpointId?: string) => {
    const user = userId ?? 'guest'
    const endpoint = endpointId ?? 'none'

    return {
        summary: `logs-summary:${user}`,
        series: `logs-series:${user}`,
        list: `logs-list:${user}`,
        endpointStats: `endpoint-stats:${endpoint}`,
        endpointSeries: `endpoint-series:${endpoint}`,
        endpointChecks: `endpoint-checks:${endpoint}`
    }
}
