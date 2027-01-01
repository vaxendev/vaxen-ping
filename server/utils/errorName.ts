const MISSING_SCHEMA_CODES = ['P2021', 'P2022', '42P01', '42703']

interface DatabaseError extends Error {
    code?: unknown
    meta?: { driverAdapterError?: { cause?: { originalCode?: unknown } } }
}

export function getErrorName(error: unknown): string {
    if (!(error instanceof Error)) return 'Unknown error'

    const { name, code: ownCode, meta } = error as DatabaseError
    const code = meta?.driverAdapterError?.cause?.originalCode ?? ownCode

    if (typeof code !== 'string' || !/^[A-Z0-9_]+$/.test(code)) return name

    return `${name} ${code}${MISSING_SCHEMA_CODES.includes(code) ? ', run pnpm prisma migrate deploy' : ''}`
}
