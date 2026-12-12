import { checkEndpoint } from "../utils/checkEndpoint"

export default defineEventHandler(async () => {
    const urls = [
        'https://vexaespor.com',
        'https://vexa.vaxen.site',
        'https://vexagaming.com',
        'https://vaxen.space',
        'https://vaxen.dev',
        'https://tolga.best',

    ]

    const results = await Promise.all(
        urls.map(url => checkEndpoint(url))
    )

    return results
})