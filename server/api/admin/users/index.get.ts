import { adminUserSelect, requireAdmin, toAdminUser } from '../../../utils/admin'
import { adminUsersQuerySchema } from '../../../utils/adminSchema'
import { escapeLike } from '../../../utils/logQuerySchema'
import { prisma } from '../../../utils/prisma'

export default defineEventHandler(async (event) => {
    try {
        await requireAdmin(event)

        const { page, pageSize, search } = await getValidatedQuery(event, adminUsersQuerySchema.parse)

        const matchesSearch = {
            contains: escapeLike(search),
            mode: 'insensitive' as const
        }

        const where = search
            ? { OR: [{ username: matchesSearch }, { email: matchesSearch }] }
            : {}

        const [users, total] = await Promise.all([
            prisma.user.findMany({
                where,
                orderBy: [
                    { createdAt: 'desc' },
                    { id: 'desc' }
                ],
                skip: (page - 1) * pageSize,
                take: pageSize,
                select: adminUserSelect
            }),
            prisma.user.count({ where })
        ])

        return { items: users.map(toAdminUser), total, page, pageSize }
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
