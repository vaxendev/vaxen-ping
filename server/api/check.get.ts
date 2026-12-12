import { checkEndpoint } from "../utils/checkEndpoint"

export default defineEventHandler(async () => {
    const urls = [
        'https://example.com',
        'https://example.org',
        'https://example.net',
        'https://example.com1',
        'https://exampe.com1',
        'https://example.com1',

    ]

    const results = await Promise.all(
        urls.map(url => checkEndpoint(url))
    )

    return results
})