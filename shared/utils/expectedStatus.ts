export const expectedStatusPattern = /^(2xx-3xx|2xx|[2-5]\d{2})$/

export function isExpectedStatus(statusCode: number, expected: string): boolean {
    if (expected === '2xx-3xx') return statusCode >= 200 && statusCode < 400

    if (expected === '2xx') return statusCode >= 200 && statusCode < 300

    return String(statusCode) === expected
}
