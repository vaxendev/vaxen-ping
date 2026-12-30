export async function mapWithConcurrency<T, R>(
    items: readonly T[],
    limit: number,
    run: (item: T) => Promise<R>
): Promise<R[]> {
    const results: R[] = []
    const queue = items.entries()
    let hasFailed = false

    const runNext = async () => {
        for (const [index, item] of queue) {
            try {
                results[index] = await run(item)
            } catch (error: unknown) {
                hasFailed = true
                throw error
            }

            if (hasFailed) return
        }
    }

    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, runNext))

    return results
}
