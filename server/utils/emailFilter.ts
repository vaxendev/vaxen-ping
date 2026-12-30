import { escapeLike } from './logQuerySchema.ts'

// Prisma's insensitive equals is an ILIKE, so wildcards in the address must be escaped
export function getEmailFilter(email: string): { equals: string, mode: 'insensitive' } {
    return { equals: escapeLike(email.trim()), mode: 'insensitive' }
}
