import { prisma } from "../../utils/prisma"
import { Prisma } from '../../generated/prisma/client'
import { omitCheckLease } from '../../utils/endpointFields'
import { requireSession } from '../../utils/session'
import { assertCheckableUrl, endpointSchema } from '../../utils/endpointSchema'

export default defineEventHandler(async (event) => {
    const session = await requireSession(event)

    const body = await readValidatedBody(
        event,
        endpointSchema.parse
    )

    assertCheckableUrl(body.url)

    try {
        const endpoint = await prisma.$transaction(async (tx) => {
            const endpointCount = await tx.endpoint.count({
                where: {
                    userId: session.userId
                }
            })

            if (endpointCount >= session.user.endpointLimit) {
                throw createError({
                    statusCode: 403,
                    statusMessage: 'Endpoint limit reached'
                })
            }

            return await tx.endpoint.create({
                data: {
                    ...body,
                    userId: session.userId
                },
                omit: omitCheckLease
            })
        }, {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable
        })

        setResponseStatus(event, 201)

        return endpoint
    } catch (error: unknown) {
        if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === 'P2034'
        ) {
            throw createError({
                statusCode: 409,
                statusMessage: 'Concurrent request conflict. Please try again.'
            })
        }

        if (isError(error)) {
            throw error
        }

        throw createError({
            statusCode: 500,
            statusMessage: 'Internal Server Error'
        })
    }
})