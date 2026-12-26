import { z } from 'zod'

export const seriesQuerySchema = z.object({
    range: z.enum(['30', '60', '360', '1440', '10080']).default('30').transform(Number),
    endpointId: z.uuid().optional()
})
