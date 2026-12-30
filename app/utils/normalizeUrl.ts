export const normalizeUrl = (url: string) => {
    const value = url.trim()

    return /^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : `https://${value}`
}

export const getUrlProblem = (url: string) => {
    const parsed = URL.parse(url)

    // Chrome escapes characters in a hostname that the server rejects
    if (!parsed || parsed.hostname.includes('%')) return 'The URL is not valid'
    if (!/^https?:$/.test(parsed.protocol)) return 'Only http and https URLs can be checked'
}
