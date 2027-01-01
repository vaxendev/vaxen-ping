import { appendFileSync, renameSync, statSync } from 'node:fs'

const MAX_BYTES = 5 * 1024 * 1024
const MAX_LINE_LENGTH = 2000

export function createLimitedLog(file, maxBytes = MAX_BYTES) {
    return (text) => {
        const line = `${new Date().toISOString()} ${text.slice(0, MAX_LINE_LENGTH)}\n`

        try {
            const size = statSync(file, { throwIfNoEntry: false })?.size ?? 0

            if (size > 0 && size + Buffer.byteLength(line) > maxBytes) {
                renameSync(file, `${file}.1`)
            }

            appendFileSync(file, line)
        } catch {
            return
        }
    }
}
