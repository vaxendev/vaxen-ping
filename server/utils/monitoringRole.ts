const roles = ['all', 'web', 'worker'] as const

export type MonitoringRole = typeof roles[number]

export function getMonitoringRole(value: string | undefined): MonitoringRole {
    if (!value) return 'all'

    const role = roles.find(role => role === value)

    if (!role) {
        throw new Error('MONITORING_ROLE must be all, web or worker')
    }

    return role
}
