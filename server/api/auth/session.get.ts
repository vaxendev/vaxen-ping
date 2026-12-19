import { requireSession } from "../../utils/session";

export default defineEventHandler(async (event) => {
    setResponseHeader(event, 'Cache-Control', 'no-store')
    
    const session = await requireSession(event)

    return {
        success: true,
        user: session.user,
        session: {
            id: session.id,
            expiresAt: session.expiresAt
        }
    }
})