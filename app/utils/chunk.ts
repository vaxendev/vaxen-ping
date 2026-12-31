export const chunk = <T>(items: T[], size: number): T[][] =>
    Array.from(
        { length: Math.ceil(items.length / size) },
        (_, index) => items.slice(index * size, (index + 1) * size)
    )

// The server accepts at most this many ids in one bulk request
const BULK_SIZE = 100

export const sendInChunks = async (
    ids: string[],
    send: (ids: string[]) => Promise<{ count: number }>
) => {
    let count = 0
    let error: unknown
    const failedIds: string[] = []

    for (const part of chunk(ids, BULK_SIZE)) {
        if ((error as { statusCode?: number } | undefined)?.statusCode === 401) {
            failedIds.push(...part)
            continue
        }

        try {
            count += (await send(part)).count
        } catch (cause) {
            failedIds.push(...part)
            error = cause
        }
    }

    return { count, failedIds, error }
}
