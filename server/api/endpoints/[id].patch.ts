import { prisma } from "../../utils/prisma"
import { assertCheckableUrl, updateEndpointSchema } from "../../utils/endpointSchema"
import { shouldResetCheck } from "../../utils/checkGuard"
import { Prisma } from "../../generated/prisma/client"
import { omitCheckLease } from '../../utils/endpointFields'
import { requireSession } from '../../utils/session'

export default defineEventHandler(async (event) => {
    try {
        const session = await requireSession(event)

        const id = getRouterParam(event, 'id')
    
        if (!id) {
            throw createError({
                statusCode: 400,
                statusMessage: 'Endpoint ID is required'
            })
        }
    
        const body = await readValidatedBody(
            event,
            updateEndpointSchema.parse
        )

        const stored = await prisma.endpoint.findUnique({
            where: {
                id,
                userId: session.userId
            },
            select: {
                url: true,
                method: true,
                expectedStatus: true
            }
        })

        if (!stored) {
            throw createError({
                statusCode: 404,
                statusMessage: 'Endpoint not found'
            })
        }

        if (body.url !== undefined) {
            assertCheckableUrl(body.url, stored.url)
        }

        const reset = shouldResetCheck(stored, body)
            ? {
                status: 'PENDING' as const,
                lastCheckAt: null,
                isSlow: false,
                statusChangedAt: null
            }
            : {}
    
        const endpoint = await prisma.endpoint.update({
            where: {
                id,
                userId: session.userId
            },
            data: {
                ...body,
                ...reset
            },
            omit: omitCheckLease
        })

        return endpoint
    } catch (error: unknown) {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
            if (error.code === 'P2025') {
                throw createError({
                    statusCode: 404,
                    statusMessage: 'Endpoint not found'
                })
            }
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