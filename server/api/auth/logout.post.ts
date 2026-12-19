import { prisma } from '../../utils/prisma'
import { createHash } from 'node:crypto'

export default defineEventHandler(async (event) => {
    const token = getCookie(event, 'session')

    if (token) {
        const tokenHash = createHash('sha256')
            .update(token)
            .digest('hex')
    
        await prisma.session.deleteMany({
            where: {
                tokenHash
            }
        })
    }

    deleteCookie(event, 'session', {
        path: '/'
    })

    return {
        success: true,
        message: 'Logged out successfully'
    }
})