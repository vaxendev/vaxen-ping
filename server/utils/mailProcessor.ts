import type { ClaimedMail } from '../queues/mailQueue.ts'
import { getErrorName } from './errorName.ts'
import { MAIL_ATTEMPTS, MAIL_RETRY_DELAY_MS } from './monitoringLimits.ts'
import { saveUntilDone } from './saveUntilDone.ts'

export function createMailProcessor({ process, finish, retry, saveRetryMs }: {
    process(mail: ClaimedMail): Promise<'done' | 'retry'>
    finish(mail: ClaimedMail): Promise<unknown>
    retry(mail: ClaimedMail, delayMs: number): Promise<unknown>
    saveRetryMs?: number
}): (mail: ClaimedMail) => Promise<void> {
    return async (mail) => {
        const result = await process(mail).catch((error: unknown) => {
            console.error(`[Mail] Unexpected error (${getErrorName(error)})`)

            return 'retry' as const
        })
        const isFinished = result === 'done' || mail.attempts >= MAIL_ATTEMPTS

        await saveUntilDone(
            () => isFinished ? finish(mail) : retry(mail, MAIL_RETRY_DELAY_MS * 2 ** (mail.attempts - 1)),
            { retryMs: saveRetryMs }
        )
    }
}
