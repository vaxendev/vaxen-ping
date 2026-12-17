import { z } from "zod"

export const endpointSchema = z.object({
    name: z.string().trim().min(1).max(100),
    url: z.url({
        protocol: /^https?$/
    }),
    method: z.enum([
        "GET",
        "POST",
        "PUT",
        "PATCH",
        "DELETE",
        "HEAD",
        "OPTIONS"
    ]).optional(),
    interval: z.number().int().min(5).max(86400).optional(),
    timeout: z.number().int().min(1000).max(30000).optional(),
    isPaused: z.boolean().optional()
})

export const bulkUpdateEndpointSchema = z.object({
    ids: z.array(z.uuid()).min(1),
    isPaused: z.boolean()
})

export const bulkDeleteEndpointSchema = z.object({
    ids: z.array(z.uuid()).min(1)
})

export const updateEndpointSchema = endpointSchema.partial()