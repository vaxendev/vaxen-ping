export interface EndpointFormState {
    name: string
    url: string
    method: 'GET' | 'HEAD'
    interval: number
    timeout: number
    expectedStatus: string
    enabled: boolean
}
