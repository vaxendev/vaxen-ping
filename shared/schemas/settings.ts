import { z } from 'zod'
import { retentionDays } from '../utils/settings.ts'

const httpsUrl = z.string().trim().max(2048, 'The URL is too long')
    .pipe(z.url({ protocol: /^https$/, error: 'Enter a URL that starts with https://' }))

const settingsShape = z.strictObject({
    defaultInterval: z.number().int().min(5).max(86400),
    defaultTimeout: z.number().int().min(1000).max(30000),
    autoMonitoring: z.boolean(),
    logRetentionDays: z.literal([...retentionDays]),
    webhookEnabled: z.boolean(),
    webhookUrl: z.preprocess(
        value => typeof value === 'string' && !value.trim() ? null : value,
        httpsUrl.nullable()
    ),
    notifyOffline: z.boolean(),
    notifyRecovered: z.boolean(),
    notifySlow: z.boolean(),
    slowThresholdMs: z.number().int().min(1).max(30000)
})

export const settingsSchema = settingsShape.refine(
    ({ webhookEnabled, webhookUrl }) => !webhookEnabled || webhookUrl !== null,
    { path: ['webhookUrl'], error: 'Enter a webhook URL' }
)

export const settingsPatchSchema = settingsShape.partial()

export const webhookTestSchema = z.object({ url: httpsUrl })
