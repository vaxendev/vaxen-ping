import { settingsSchema } from '../../shared/schemas/settings.ts'
import type { Settings } from '../../shared/utils/settings'

export type SettingsErrors = Partial<Record<keyof Settings, string>>

const normalize = (settings: Settings): Settings => ({
    ...settings,
    webhookUrl: settings.webhookUrl?.trim() || null
})

export function getChangedSettings(saved: Settings, form: Settings): Partial<Settings> {
    const before = normalize(saved)
    const after = normalize(form)
    const keys = Object.keys(after) as (keyof Settings)[]

    return Object.fromEntries(
        keys.filter(key => after[key] !== before[key]).map(key => [key, after[key]])
    )
}

export function getSettingsErrors(form: Settings): SettingsErrors {
    const issues = settingsSchema.safeParse(form).error?.issues ?? []

    return Object.fromEntries(issues.map(({ path, message }) => [
        path[0],
        path[0] === 'slowThresholdMs' ? 'Enter a whole number from 1 to 30000' : message
    ]))
}
