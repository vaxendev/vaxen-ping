type EndpointCheck = {
    responseTime: number | null
    status: 'online' | 'offline'
    lastCheck: number,
}

export const useEndpointHistory = () => {
    const history = useState<Record<string, EndpointCheck[]>>(
        'endpoint-history',
        () => ({})
    )

    function addCheck(url: string, check: EndpointCheck) {
        const checks = history.value[url] ?? []

        if (checks.some(item => item.lastCheck === check.lastCheck)) return

        history.value[url] = [...checks, check]
            .sort((a, b) => a.lastCheck - b.lastCheck)
            .slice(-1440)
    }

    return { history, addCheck }
}