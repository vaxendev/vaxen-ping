export const retentionDays = [7, 14, 30, 90] as const

export interface Settings {
    defaultInterval: number
    defaultTimeout: number
    autoMonitoring: boolean
    logRetentionDays: number
    webhookEnabled: boolean
    webhookUrl: string | null
    notifyOffline: boolean
    notifyRecovered: boolean
    notifySlow: boolean
    slowThresholdMs: number
}

export const defaultSettings: Settings = {
    defaultInterval: 60,
    defaultTimeout: 5000,
    autoMonitoring: true,
    logRetentionDays: 30,
    webhookEnabled: false,
    webhookUrl: null,
    notifyOffline: true,
    notifyRecovered: true,
    notifySlow: false,
    slowThresholdMs: 1000
}
