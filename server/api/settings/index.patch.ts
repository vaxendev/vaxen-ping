import { settingsPatchSchema, settingsSchema } from '#shared/schemas/settings'
import { prisma } from '../../utils/prisma'
import { requireSession } from '../../utils/session'
import { assertWebhookUrl, getUserSettings, parseSettingsInput } from '../../utils/userSettings'

export default defineEventHandler(async (event) => {
    try {
        const { userId } = await requireSession(event)
        const changes = parseSettingsInput(settingsPatchSchema, await readBody(event))
        const stored = await getUserSettings(userId)
        const settings = parseSettingsInput(settingsSchema, { ...stored, ...changes })

        if (settings.webhookUrl) {
            assertWebhookUrl(settings.webhookUrl, 'webhookUrl', stored.webhookUrl)
        }

        await prisma.userSettings.upsert({
            where: { userId },
            create: { userId, ...settings },
            update: changes
        })

        return settings
    } catch (error: unknown) {
        if (isError(error)) {
            throw error
        }

        throw createError({
            statusCode: 500,
            statusMessage: 'Internal Server Error'
        })
    }
})
