import { webhookTestSchema } from '#shared/schemas/settings'
import { sendWebhook } from '../../../services/webhooks'
import { enforceRateLimit } from '../../../utils/authRateLimit'
import { requireSession } from '../../../utils/session'
import { assertWebhookUrl, parseSettingsInput } from '../../../utils/userSettings'

export default defineEventHandler(async (event) => {
    try {
        const { userId } = await requireSession(event)

        await enforceRateLimit(event, `webhook-test:${userId}`, 5, 60)

        const { url } = parseSettingsInput(webhookTestSchema, await readBody(event))

        assertWebhookUrl(url, 'url')

        const { outcome, error } = await sendWebhook(url, 'TEST', null)

        if (outcome !== 'delivered') {
            throw createError({
                statusCode: 502,
                statusMessage: error ?? undefined
            })
        }

        return { success: true }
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
