export function toCsvRow(cells: (string | number | null)[]): string {
    const row = cells.map((cell) => {
        if (cell === null) return ''

        // Spreadsheets run cells that start like this as a formula
        const text = typeof cell === 'string' && /^[=+\-@\t\r]/.test(cell) ? `'${cell}` : String(cell)

        return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
    })

    return `${row.join(',')}\r\n`
}
