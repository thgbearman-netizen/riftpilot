import fs from 'node:fs'
import path from 'node:path'
import { URL } from 'node:url'
import { app } from 'electron'

export interface DesktopConfig {
  apiBaseUrl: string
  deviceName: string
}

function packagedConfigUrl(): string | null {
  try {
    const file = path.join(process.resourcesPath, 'app-config.json')
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { apiBaseUrl?: unknown }
    return typeof parsed.apiBaseUrl === 'string' ? parsed.apiBaseUrl.trim() : null
  } catch {
    return null
  }
}

export function loadDesktopConfig(): DesktopConfig {
  const configured = process.env.RIFTPILOT_API_URL?.trim() || packagedConfigUrl()
  const raw = configured || (app.isPackaged ? '' : 'http://127.0.0.1:8787')
  if (!raw) throw new Error('RiftPilot has no backend URL. Set RIFTPILOT_API_URL or include resources/app-config.json.')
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
