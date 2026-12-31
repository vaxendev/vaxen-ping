export interface SampleEndpoint {
    name: string
    url: string
    status: 'ONLINE' | 'OFFLINE'
    responseTime: number
    history: number[]
    uptime: { online: number, total: number }
    blocks: ('online' | 'offline' | 'unknown')[]
}

export interface SampleAlert {
    title: string
    request: string
    fields: { name: string, value: string }[]
}

const createBlocks = (offlineIndex?: number): SampleEndpoint['blocks'] =>
    Array.from({ length: 24 }, (_, index) => index === offlineIndex ? 'offline' : 'online')

export const sampleEndpoints: SampleEndpoint[] = [
    {
        name: 'Public API',
        url: 'https://api.example.com/health',
        status: 'ONLINE',
        responseTime: 142,
        history: [138, 145, 140, 151, 147, 139, 136, 144, 158, 149, 141, 142],
        uptime: { online: 1440, total: 1440 },
        blocks: createBlocks()
    },
    {
        name: 'Website',
        url: 'https://www.example.com/',
        status: 'ONLINE',
        responseTime: 86,
        history: [82, 85, 91, 88, 84, 83, 97, 92, 87, 85, 89, 86],
        uptime: { online: 1438, total: 1440 },
        blocks: createBlocks(9)
    },
    {
        name: 'Orders API',
        url: 'https://orders.example.com/health',
        status: 'OFFLINE',
        responseTime: 212,
        history: [186, 181, 190, 184, 188, 193, 187, 195, 201, 198, 207, 212],
        uptime: { online: 1428, total: 1440 },
        blocks: createBlocks(23)
    },
    {
        name: 'Docs',
        url: 'https://docs.example.com/',
        status: 'ONLINE',
        responseTime: 64,
        history: [61, 63, 60, 66, 71, 65, 62, 64, 63, 68, 62, 64],
        uptime: { online: 1440, total: 1440 },
        blocks: createBlocks()
    }
]

export const sampleAlerts: { offline: SampleAlert, recovered: SampleAlert } = {
    offline: {
        title: 'Orders API is down',
        request: 'GET https://orders.example.com/health',
        fields: [
            { name: 'Reason', value: 'The server answered with HTTP 503' },
            { name: 'Status code', value: '503' },
            { name: 'Response time', value: '212 ms' }
        ]
    },
    recovered: {
        title: 'Orders API is back up',
        request: 'GET https://orders.example.com/health',
        fields: [
            { name: 'Status code', value: '200' },
            { name: 'Response time', value: '184 ms' },
            { name: 'Downtime', value: '12 min' }
        ]
    }
}
