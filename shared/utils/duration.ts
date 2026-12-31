const units: [string, number][] = [['d', 86_400], ['h', 3600], ['min', 60], ['s', 1]]

export function formatDuration(seconds: number, maxUnits = units.length): string {
    const first = units.findIndex(([, size]) => seconds >= size)

    if (first === -1) return `${seconds} s`

    let rest = seconds

    return units.slice(first, first + maxUnits)
        .map(([unit, size]) => {
            const value = size === 1 ? rest : Math.floor(rest / size)

            rest -= value * size

            return value ? `${value} ${unit}` : ''
        })
        .filter(Boolean)
        .join(' ')
}
