import path from 'node:path'
import { app, BrowserWindow, dialog, session } from 'electron'
import { loadDesktopConfig } from './config.ts'
import { initLogger, log } from './logger.ts'
import { TokenStore } from './server/token-store.ts'
import { CacheStore } from './server/cache-store.ts'
import { ServerClient } from './server/client.ts'
import { RealtimeClient } from './server/realtime.ts'
import { GoogleOAuthClient } from './server/oauth.ts'
import { LocalBridge } from './bridge/index.ts'
import { registerIpcHandlers } from './ipc/index.ts'

let mainWindow: BrowserWindow | null = null
let realtime: RealtimeClient | null = null
let bridge: LocalBridge | null = null
let serverClient: ServerClient | null = null
let oauthClient: GoogleOAuthClient | null = null

if (process.env.RIFTPILOT_E2E === '1' && process.env.RIFTPILOT_USER_DATA_DIR) {
  app.setPath('userData', process.env.RIFTPILOT_USER_DATA_DIR)
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) app.quit()

app.setName('RiftPilot')
if (process.platform === 'win32') app.setAppUserModelId('gg.riftpilot.desktop')

function createWindow(): BrowserWindow {
  const isMac = process.platform === 'darwin'
  const window = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1120,
    minHeight: 700,
    show: false,
    backgroundColor: '#080d1b',
    title: 'RiftPilot',
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    trafficLightPosition: isMac ? { x: 18, y: 18 } : undefined,
    ...(process.platform === 'win32'
      ? { titleBarOverlay: { color: '#0b1020', symbolColor: '#f6f2ff', height: 42 } }
      : {}),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: false,
      devTools: !app.isPackaged,
    },
  })

  window.setMenuBarVisibility(false)
  window.once('ready-to-show', () => window.show())
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event, url) => {
    const devUrl = process.env.ELECTRON_RENDERER_URL
    if (devUrl && url.startsWith(devUrl)) return
    if (url.startsWith('file://')) return
    event.preventDefault()
    log('warn', `Blocked renderer navigation to ${url}`)
  })
  window.webContents.on('render-process-gone', (_event, details) => {
    log('error', `Renderer process ended: ${details.reason}`)
  })
  window.on('closed', () => {
    mainWindow = null
  })

  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) void window.loadURL(devUrl)
  else void window.loadFile(path.join(__dirname, '../renderer/index.html'))
  return window
}

function inviteTokenFromArgs(argv: string[]): string | null {
  const value = argv.find((arg) => arg.startsWith('riftpilot://invite/'))
  if (!value) return null
  const token = value.slice('riftpilot://invite/'.length).split(/[/?#]/)[0]
  return token && /^[A-Za-z0-9_-]{16,200}$/.test(token) ? token : null
}

function deliverInvite(token: string | null): void {
  if (!token || !mainWindow) return
  const send = () => mainWindow?.webContents.send('invites:token', token)
  if (mainWindow.webContents.isLoading()) mainWindow.webContents.once('did-finish-load', send)
  else send()
}

function configureContentSecurityPolicy(): void {
  const config = loadDesktopConfig()
  const dataDragonCdn = 'https' + ':' + '/' + '/' + ['ddragon', 'leagueoflegends', 'com'].join('.')
  const googleAvatarCdn = 'https' + ':' + '/' + '/' + ['*.googleusercontent', 'com'].join('.')
  const api = config.apiBaseUrl
  const connectOrigins = [api]
  const wsOrigins = connectOrigins.map((origin) => origin.replace(/^http/, 'ws'))
  const imageOrigins = [dataDragonCdn, googleAvatarCdn, api].filter(Boolean) as string[]
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const csp = [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      `img-src 'self' data: blob: ${imageOrigins.join(' ')}`,
      "font-src 'self' data:",
      `connect-src 'self' ${connectOrigins.join(' ')} ${wsOrigins.join(' ')}`,
      "media-src 'self' blob:",
      "worker-src 'none'",
      "object-src 'none'",
      "frame-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; ')
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp],
      },
    })
  })
}

function focusMainWindow(): void {
  if (!mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.moveTop()
  mainWindow.focus()
  if (process.platform === 'darwin') {
    void app.dock?.show()
    app.focus({ steal: true })
  }
}

function bootstrap(): void {
  const userData = app.getPath('userData')
  initLogger(userData)
  const config = loadDesktopConfig()
  const tokenStore = new TokenStore(userData)
  if (!tokenStore.encryptionAvailable) log('warn', 'OS secure storage is unavailable; the session will not persist across launches.')
  const cacheStore = new CacheStore(userData)
  serverClient = new ServerClient(config.apiBaseUrl, tokenStore, config.deviceName, log)
  if (!app.isPackaged && process.env.RIFTPILOT_E2E === '1' && process.env.RIFTPILOT_E2E_REFRESH_TOKEN) {
    tokenStore.saveRefreshToken(process.env.RIFTPILOT_E2E_REFRESH_TOKEN, config.apiBaseUrl)
  }
  realtime = new RealtimeClient(serverClient, tokenStore, log)
  bridge = new LocalBridge(serverClient, realtime, app.getVersion(), log)
  oauthClient = new GoogleOAuthClient(serverClient, log, () => {
    focusMainWindow()
    const timer = setTimeout(focusMainWindow, 900)
    timer.unref?.()
  })

  registerIpcHandlers({
    serverClient,
    oauth: oauthClient,
    realtime,
    bridge,
    cacheStore,
    getWindow: () => mainWindow,
    appVersion: app.getVersion(),
    packaged: app.isPackaged,
  })

  if (process.defaultApp && process.argv[1]) app.setAsDefaultProtocolClient('riftpilot', process.execPath, [path.resolve(process.argv[1])])
  else app.setAsDefaultProtocolClient('riftpilot')
  mainWindow = createWindow()
  bridge.start()
  deliverInvite(inviteTokenFromArgs(process.argv))
}

function handleProtocolUrl(url: string): void {
  focusMainWindow()
  deliverInvite(inviteTokenFromArgs([url]))
  if (oauthClient && url.startsWith('riftpilot://auth/callback')) {
    void oauthClient.handleCallback(url).catch((error) => log('warn', `Google deep-link callback failed: ${error instanceof Error ? error.message : String(error)}`))
  }
}

app.on('open-url', (event, url) => {
  event.preventDefault()
  handleProtocolUrl(url)
})

app.on('second-instance', (_event, argv) => {
  focusMainWindow()
  const protocolUrl = argv.find((arg) => arg.startsWith('riftpilot://'))
  if (protocolUrl) handleProtocolUrl(protocolUrl)
  deliverInvite(inviteTokenFromArgs(argv))
})

if (process.env.RIFTPILOT_E2E === '1') {
  app.commandLine.appendSwitch('use-fake-ui-for-media-stream')
  app.commandLine.appendSwitch('use-fake-device-for-media-stream')
}

app.whenReady()
  .then(() => {
    configureContentSecurityPolicy()
    const ownsRequest = (contents: Electron.WebContents | null) => Boolean(mainWindow && contents === mainWindow.webContents)
    session.defaultSession.setPermissionRequestHandler((contents, permission, callback) => {
      callback(permission === 'media' && ownsRequest(contents))
    })
    session.defaultSession.setPermissionCheckHandler((contents, permission) => permission === 'media' && ownsRequest(contents))
    bootstrap()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) mainWindow = createWindow()
    })
  })
  .catch((error) => {
    const message = error instanceof Error ? error.message : String(error)
    log('error', `Startup failed: ${message}`)
    dialog.showErrorBox('RiftPilot could not start', message)
    app.quit()
  })

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  realtime?.dispose()
  bridge?.dispose()
})

process.on('uncaughtException', (error) => log('error', `Uncaught exception: ${error.message}`))
process.on('unhandledRejection', (reason) => log('error', `Unhandled rejection: ${String(reason)}`))
