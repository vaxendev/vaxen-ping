import { z } from 'zod'

export const seriesQuerySchema = z.object({
    range: z.enum(['30', '60', '360', '1440', '10080']).default('30').transform(Number),
    endpointId: z.uuid().optional()
})

const pageQuery = {
    page: z.coerce.number().int().min(1).max(1_000_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(200).default(25)
}

export const logsQuerySchema = z.object({
    ...pageQuery,
    status: z.enum(['all', 'ONLINE', 'OFFLINE']).default('all'),
    // Minutes, 0 means all time
    range: z.enum(['30', '60', '1440', '10080', '0']).default('1440').transform(Number),
    // PostgreSQL cannot store a NUL character
    search: z.string().trim().max(200).refine(value => !value.includes('\0')).default('')
})

export const endpointLogsQuerySchema = z.object({
    ...pageQuery,
    status: z.enum(['all', 'ONLINE', 'OFFLINE', 'PENDING']).default('all')
})

// Prisma's contains treats % and _ as wildcards
export function escapeLike(value: string) {
    return value.replace(/[\\%_]/g, '\\$&')
}
