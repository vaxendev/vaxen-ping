import { deleteUserLogs } from '../../utils/logDeletion'
import { prisma } from "../../utils/prisma"
import { requireSession } from '../../utils/session'

export default defineEventHandler(async (event) => {
    try {
        const session = await requireSession(event)

        return {
            success: true,
            count: await deleteUserLogs(prisma, session.userId)
        } 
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