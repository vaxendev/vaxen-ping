export async function checkEndpoint(url: string) {
    let statusCode: number | null = null
    let status: 'online' | 'offline' = 'offline'
    let responseTime: number | null = null
    let errorMessage: string | null = null

    try {
        const start = performance.now()

        const response = await fetch(url, {
            signal: AbortSignal.timeout(5000)
        })

        const end = performance.now()

        statusCode = response.status
        status = response.ok ? 'online' : 'offline'
        responseTime = Math.round(end - start)
    } catch (error: unknown) {
        console.error(error)

        errorMessage = 'Request failed'
    }

    return {
        url,
        statusCode,
        status,
        responseTime,
        errorMessage,
        lastCheck: Date.now()
    }
}