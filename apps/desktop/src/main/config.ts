import { URL } from 'node:url'

export interface DesktopConfig {
  apiBaseUrl: string
  deviceName: string
}

export function loadDesktopConfig(): DesktopConfig {
  const raw = process.env.RIFTPILOT_API_URL?.trim() || 'http://127.0.0.1:8787'
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    throw new Error('RIFTPILOT_API_URL is not a valid URL.')
  }
  const loopback = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '::1'
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && loopback)) {
    throw new Error('The backend URL must use HTTPS unless it is a loopback address.')
  }
  return {
    apiBaseUrl: parsed.origin,
    deviceName: `RiftPilot Desktop (${process.platform})`,
  }
}
