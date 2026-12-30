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
            // Nuxt prints thrown 5xx errors with their stack in development, but this one is expected
            const failure = { statusCode: 502, statusMessage: error ?? 'Could not reach the webhook' }

            setResponseStatus(event, failure.statusCode, failure.statusMessage)

            return failure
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
