export function toCsvRow(cells: (string | number | null)[]): string {
    const row = cells.map((cell) => {
        if (cell === null) return ''

        // Spreadsheets run text that starts like this as a formula. Excel in some locales also starts a new cell at a semicolon.
        const text = typeof cell === 'string'
            ? cell.replace(/(^|[;\r\n])(?=[\s"]*[=+\-@\t\r])/g, "$1'")
            : String(cell)

        return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
    })

    return `${row.join(',')}\r\n`
}
