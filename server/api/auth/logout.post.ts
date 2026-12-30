import { prisma } from '../../utils/prisma'
import { hashAuthToken } from '../../utils/authTokens'

export default defineEventHandler(async (event) => {
    const token = getCookie(event, 'session')

    if (token) {
        const tokenHash = hashAuthToken(token)
    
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