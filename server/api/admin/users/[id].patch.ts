import { z } from 'zod'
import { Prisma } from '../../../generated/prisma/client'
import { adminUserSelect, requireAdmin, toAdminUser } from '../../../utils/admin'
import { adminUserPatchSchema } from '../../../utils/adminSchema'
import { prisma } from '../../../utils/prisma'

export default defineEventHandler(async (event) => {
    try {
        const { userId } = await requireAdmin(event)
        const { id } = await getValidatedRouterParams(event, z.object({ id: z.uuid() }).parse)
        const { endpointLimit, isActive } = await readValidatedBody(event, adminUserPatchSchema.parse)

        if (isActive === false && id === userId) {
            throw createError({
                statusCode: 400,
                statusMessage: 'You cannot disable your own account'
            })
        }

        const user = await prisma.$transaction(async (tx) => {
            // The update comes first: a login that is running locks the same row, so its
            // session is either saved before the deletion below or not created at all
            const updated = await tx.user.update({
                where: { id },
                data: { endpointLimit, isActive },
                select: adminUserSelect
            })

            if (isActive === false) {
                await tx.session.deleteMany({ where: { userId: id } })
            }

            return updated
        })

        return toAdminUser(user)
    } catch (error: unknown) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
            throw createError({
                statusCode: 404,
                statusMessage: 'User not found'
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
