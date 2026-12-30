import Bowser from 'bowser'
import type { H3Event } from 'h3'
import { getClientIP } from './authRateLimit'

export function getDeviceInfo(event: H3Event) {
    const userAgent = getHeader(event, 'user-agent') || ''
    const ipAddress = getClientIP(event)

    const parser = userAgent
        ? Bowser.getParser(userAgent)
        : null

    const os = parser?.getOSName() || 'Unknown'
    const browser = parser?.getBrowserName() || 'Unknown'
    const deviceType = parser?.getPlatformType() || 'Unknown'

    const deviceName = `${os} · ${browser}`

    return {
        ipAddress,
        userAgent,
        deviceName,
        deviceType,
        os,
        browser
    }
}