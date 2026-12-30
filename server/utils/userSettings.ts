import type { z } from 'zod'
import { defaultSettings, type Settings } from '#shared/utils/settings'
import type { Prisma } from '../generated/prisma/client'
import { getCheckErrorMessage } from './checkErrorMessage'
import { prisma } from './prisma'
import { getChangedUrlProblem } from './validateTargetUrl'

const settingsSelect = {
    defaultInterval: true,
    defaultTimeout: true,
    autoMonitoring: true,
    logRetentionDays: true,
    webhookEnabled: true,
    webhookUrl: true,
    notifyOffline: true,
    notifyRecovered: true,
    notifySlow: true,
    slowThresholdMs: true
} as const satisfies Record<keyof Settings, true>

export async function getUserSettings(
    userId: string,
    db: Prisma.TransactionClient = prisma
): Promise<Settings> {
    const stored = await db.userSettings.findUnique({ where: { userId }, select: settingsSelect })

    return { ...defaultSettings, ...stored }
}

export function parseSettingsInput<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
    const result = schema.safeParse(input)

    if (!result.success) {
        const issue = result.error.issues[0]

        throw createError({
            statusCode: 400,
            statusMessage: issue?.message,
            data: { field: issue?.path[0] ?? null }
        })
    }

    return result.data
}

export function assertWebhookUrl(url: string, field: string, storedUrl?: string | null): void {
    const problem = getChangedUrlProblem(url, storedUrl ?? undefined)

    if (problem) {
        throw createError({
            statusCode: 400,
            statusMessage: getCheckErrorMessage(problem) ?? undefined,
            data: { field }
        })
    }
}
