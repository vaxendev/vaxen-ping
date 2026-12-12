export const useEndpointUptime = () => {
    const { history } = useEndpointHistory()
    
    function getUptime(url: string, hours = 24) {
        const cutoff = Date.now() - hours * 60 * 60 * 1000

        const checks = (history.value[url] ?? [])
            .filter(check => check.lastCheck >= cutoff)

        if (!checks.length) return null

        const online = checks.filter(
            check => check.status === 'online'
        ).length

        return (online / checks.length) * 100
    }

    function getUptimeBlocks(url: string) {
        const checks = history.value[url] ?? []
        const now = Date.now()
        const hour = 60 * 60 * 1000

        return Array.from({ length: 24 }, (_, index) =>     {
            const start = now - (24 - index) * hour
            const end = start + hour

            const hourlyChecks = checks.filter(check =>
                check.lastCheck >= start && check.lastCheck < end
            )

            if (!hourlyChecks.length) return 'unkown'

            const hasOffline = hourlyChecks.some(
                check => check.status === 'offline'
            )

            return hasOffline ? 'offline' : 'online'
        })
    }

    return { getUptime, getUptimeBlocks }
}