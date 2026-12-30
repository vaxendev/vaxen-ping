import { z } from 'zod'
import { logsQuerySchema } from './logQuerySchema.ts'

export const adminUsersQuerySchema = logsQuerySchema.pick({ page: true, pageSize: true, search: true })

export const adminUserPatchSchema = z.strictObject({
    endpointLimit: z.number().int().min(0).max(1000).optional(),
    isActive: z.boolean().optional()
}).refine(body => body.endpointLimit !== undefined || body.isActive !== undefined)
