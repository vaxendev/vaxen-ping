export const normalizeUrl = (url: string) => {
    const value = url.trim()

    return /^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : `https://${value}`
}
