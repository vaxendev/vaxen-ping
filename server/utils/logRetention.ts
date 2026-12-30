export function getRetentionCutoff(now: Date, days: number): Date {
    return new Date(now.getTime() - days * 86_400_000)
}
