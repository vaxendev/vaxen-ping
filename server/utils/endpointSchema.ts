import { z } from "zod"
import { expectedStatusPattern } from '#shared/utils/expectedStatus'
import { getCheckErrorMessage } from './checkErrorMessage'
import { MAX_BULK_IDS } from './monitoringLimits'
import { getChangedUrlProblem } from './validateTargetUrl'

export const endpointSchema = z.object({
    name: z.string().trim().min(1).max(100),
    url: z.url({
        protocol: /^https?$/
    }),
    method: z.enum(['GET', 'HEAD']).optional(),
    interval: z.number().int().min(5).max(86400).optional(),
    timeout: z.number().int().min(1000).max(30000).optional(),
    expectedStatus: z.string().regex(expectedStatusPattern).optional(),
    isPaused: z.boolean().optional()
})

export const bulkUpdateEndpointSchema = z.object({
    ids: z.array(z.uuid()).min(1).max(MAX_BULK_IDS),
    isPaused: z.boolean()
})

export const bulkDeleteEndpointSchema = z.object({
    ids: z.array(z.uuid()).min(1).max(MAX_BULK_IDS)
})

export const updateEndpointSchema = endpointSchema.partial()

export const assertCheckableUrl = (url: string, storedUrl?: string) => {
    const problem = getChangedUrlProblem(url, storedUrl)

    if (problem) {
        throw createError({
            statusCode: 400,
            statusMessage: getCheckErrorMessage(problem) ?? undefined,
            data: { field: 'url' }
        })
    }
}