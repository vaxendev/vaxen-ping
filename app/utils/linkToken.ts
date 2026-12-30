export const takeLinkToken = () => {
    const token = new URLSearchParams(location.hash.slice(1)).get('token') ?? ''
    const path = location.pathname + location.search

    history.replaceState(history.state, '', path)
    // The router has its own copy of the address and would save it in the state of the next page
    void useRouter().replace(path)

    return /^[0-9a-f]{64}$/.test(token) ? token : null
}
