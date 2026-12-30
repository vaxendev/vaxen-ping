import { settingsSchema } from '../../shared/schemas/settings.ts'
import { defaultSettings, type Settings } from '../../shared/utils/settings.ts'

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

export function setEdit(
    edits: Partial<Settings>,
    saved: Settings,
    key: keyof Settings,
    value: unknown,
    saving: boolean
): Partial<Settings> {
    const { [key]: _, ...others } = edits

    // During a save the old value is a change again as soon as the save is done
    return value === saved[key] && !saving ? others : { ...others, [key]: value }
}

export function getRemainingEdits(
    edits: Partial<Settings>,
    submitted: Partial<Settings>,
    saved: Settings
): Partial<Settings> {
    const keys = Object.keys(edits) as (keyof Settings)[]

    return Object.fromEntries(
        keys.filter(key => edits[key] !== submitted[key] && edits[key] !== saved[key])
            .map(key => [key, edits[key]])
    )
}

// A webhook address is hard to get back, so a reset leaves it alone
const { webhookUrl: _url, webhookEnabled: _enabled, ...otherDefaults } = defaultSettings

export const resetValues: Partial<Settings> = otherDefaults
