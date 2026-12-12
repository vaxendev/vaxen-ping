import { checkEndpoint } from "../utils/checkEndpoint"

export default defineEventHandler(async () => {
    return await checkEndpoint('https://example.com')
})