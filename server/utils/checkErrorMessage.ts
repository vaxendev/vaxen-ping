const messages = new Map([
    ['Invalid URL', 'The URL is not valid'],
    ['Invalid URL protocol', 'Only http and https URLs can be checked'],
    ['URL port is not allowed', 'Only ports 80 and 443 can be checked'],
    ['URL credentials are not allowed', 'URLs with a username or password cannot be checked'],
    ['IP address is not allowed', 'Local and private addresses cannot be checked'],
    ['HTTP method is not allowed', 'Only GET and HEAD requests can be sent'],
    ['Hostname could not be resolved', 'The hostname could not be resolved'],
    ['No valid IP address found', 'The hostname could not be resolved'],
    ['Request timeout', 'The request timed out'],
    ['fetch failed', 'Could not connect to the server']
])

// CheckLog.errorMessage can hold raw Node.js errors, so only known texts reach the browser
export const getCheckErrorMessage = (error: string | null): string | null => {
    if (error === null) return null

    if (/^HTTP \d{3}$/.test(error)) return `The server answered with ${error}`

    if (error.startsWith('getaddrinfo ')) return 'The hostname could not be resolved'

    return messages.get(error) ?? 'The check failed'
}
