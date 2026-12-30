export const getErrorName = (error: unknown): string =>
    error instanceof Error ? error.name : 'Unknown error'
