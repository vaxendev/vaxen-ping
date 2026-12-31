import type { PoolConfig } from 'pg'

export const getPoolConfig = (connectionString: string | undefined): PoolConfig => ({
    connectionString,
    max: 20,
    connectionTimeoutMillis: 10_000,
    statement_timeout: 60_000,
    query_timeout: 75_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000
})
