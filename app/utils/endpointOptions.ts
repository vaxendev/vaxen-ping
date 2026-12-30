import { defaultSettings } from '../../shared/utils/settings.ts'
import type { EndpointFormState } from '../types/endpoint'

type Option<T> = { label: string, value: T }

const formatUnit = (count: number, unit: string) => `${count} ${unit}${count === 1 ? '' : 's'}`

export const formatInterval = (seconds: number) => {
    if (seconds % 3600 === 0) return formatUnit(seconds / 3600, 'hour')
    if (seconds % 60 === 0) return formatUnit(seconds / 60, 'minute')

    return formatUnit(seconds, 'second')
}

export const formatTimeout = (milliseconds: number) => formatUnit(milliseconds / 1000, 'second')

export const intervalOptions: Option<number>[] = [30, 60, 300, 1800]
    .map(value => ({ label: formatInterval(value), value }))

export const timeoutOptions: Option<number>[] = [5000, 10000, 15000, 30000]
    .map(value => ({ label: formatTimeout(value), value }))

export const expectedStatusOptions: Option<string>[] = [
    { label: '2xx or 3xx', value: '2xx-3xx' },
    { label: '2xx only', value: '2xx' },
    ...['200', '201', '204', '301', '302', '401', '403'].map(value => ({ label: value, value }))
]

export function withCurrentOption<T extends string | number>(
    options: Option<T>[],
    value: T,
    format: (value: T) => string
): Option<T>[] {
    if (options.some(option => option.value === value)) return options

    const extended = [...options, { label: format(value), value }]

    return typeof value === 'number'
        ? extended.sort((a, b) => Number(a.value) - Number(b.value))
        : extended
}

export function createEndpointForm(defaults = {
    interval: defaultSettings.defaultInterval,
    timeout: defaultSettings.defaultTimeout,
    enabled: defaultSettings.autoMonitoring
}): EndpointFormState {
    return {
        name: '',
        url: '',
        method: 'GET',
        expectedStatus: '2xx-3xx',
        ...defaults
    }
}
