import { claimMails, finishMail, retryMail } from '../queues/mailQueue'
import { createMailProcessor } from '../utils/mailProcessor'
import { MAIL_CONCURRENCY, MAIL_POLL_MS } from '../utils/monitoringLimits'
import { prisma } from '../utils/prisma'
import { startPoller, type RunningWorker } from './poller'
import { processMail } from './processors/mail'

export const startMailWorker = (): RunningWorker =>
    startPoller({
        name: 'Mail',
        concurrency: MAIL_CONCURRENCY,
        intervalMs: MAIL_POLL_MS,
        claim: (limit, runningIds) => claimMails(prisma, limit, runningIds),
        run: createMailProcessor({
            process: processMail,
            finish: mail => finishMail(prisma, mail),
            retry: (mail, delayMs) => retryMail(prisma, mail, delayMs)
        })
    })
