import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright'
const session = JSON.parse(fs.readFileSync('/tmp/riftpilot-e2e-session.json', 'utf8'))
const base = session.baseUrl
async function login(idToken) { return fetch(`${base}/v1/auth/google`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken, deviceName: 'Notification audit' }) }).then((r) => r.json()) }
async function api(token, pathname, options = {}) { const r = await fetch(`${base}${pathname}`, { ...options, headers: { authorization: `Bearer ${token}`, ...(options.body ? { 'content-type': 'application/json' } : {}) }, body: options.body ? JSON.stringify(options.body) : undefined }); const text = await r.text(); let body = null; try { body = text ? JSON.parse(text) : null } catch { body = text } return { status: r.status, body } }
const alpha = await login('test:alpha@e2e.riftpilot.test:alpha@e2e.riftpilot.test:E2E Alpha')
const beta = await login('test:beta@e2e.riftpilot.test:beta@e2e.riftpilot.test:E2E Beta')
await api(alpha.accessToken, '/v1/me', { method: 'PATCH', body: { preferences: { desktopNotifications: false, notificationSound: true, mentionsOnly: false } } })
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'riftpilot-notify-'))
const app = await electron.launch({ args: ['.'], cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), env: { ...process.env, NODE_ENV: 'production', RIFTPILOT_API_URL: base, RIFTPILOT_E2E: '1', RIFTPILOT_E2E_REFRESH_TOKEN: alpha.refreshToken, RIFTPILOT_USER_DATA_DIR: ud }, timeout: 30000 })
const page = await app.firstWindow()
await page.waitForTimeout(6000)
await page.evaluate(() => { window.__audioPlays = []; const original = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function (...args) { window.__audioPlays.push(this.src || ''); return original.apply(this, args) } })
await page.evaluate(() => { window.location.hash = '#/' })
await page.waitForTimeout(400)
console.log('STARTUP_SILENT', (await page.evaluate(() => window.__audioPlays.length)) === 0)
const trigger = page.locator('header').getByLabel(/Notifications/)
console.log('HEADER_NOTIFICATION_BADGE', await trigger.getAttribute('aria-label'))
await api(beta.accessToken, `/v1/conversations/${session.conversationId}/messages`, { method: 'POST', body: { body: 'Incoming notification audit', clientNonce: `notify-${Date.now()}` } })
await page.waitForTimeout(2500)
const plays = await page.evaluate(() => window.__audioPlays)
console.log('INCOMING_CUE_PLAYED', plays.length > 0)
console.log('INCOMING_CUE_SOURCE', plays[0] ? plays[0].split('/').pop() : 'none')
await trigger.click()
const row = page.getByRole('menuitem').filter({ hasText: 'Incoming notification audit' }).first()
await row.waitFor({ timeout: 5000 })
console.log('PANEL_HAS_SOURCE', await row.count() > 0)
await row.click()
await page.waitForTimeout(1800)
console.log('NOTIFICATION_NAVIGATED', page.url().includes('/messages/'))
console.log('MESSAGE_HIGHLIGHTED', await page.locator('[data-message-highlight="true"]').count() > 0)
const alphaRead = await login('test:alpha@e2e.riftpilot.test:alpha@e2e.riftpilot.test:E2E Alpha')
const all = await api(alphaRead.accessToken, '/v1/conversations?kind=direct')
const target = (Array.isArray(all.body) ? all.body : all.body.conversations ?? []).find((item) => item.id === session.conversationId)
console.log('NOTIFICATION_READ_CLEARED', target?.unread === 0, `target=${target?.id === session.conversationId ? 'found' : 'missing'} unread=${target?.unread}`)
const outsider = await login('test:notify-outsider@e2e.riftpilot.test:notify-outsider@e2e.riftpilot.test:Notify Outsider')
await page.evaluate(() => { window.__audioPlays = [] })
const request = await api(outsider.accessToken, '/v1/friends/requests', { method: 'POST', body: { userId: session.alpha.userId } })
await page.waitForTimeout(1200)
console.log('FRIEND_REQUEST_CUE', (await page.evaluate(() => window.__audioPlays.length)) > 0)
await trigger.click()
const requestRow = page.getByRole('menuitem').filter({ hasText: 'Notify Outsider' }).first()
if (await requestRow.count()) { await requestRow.click(); await page.waitForTimeout(600); console.log('FRIEND_REQUEST_NAVIGATED', page.url().includes('/friends?request=')) } else { console.log('FRIEND_REQUEST_NAVIGATED', false) }
await app.close()
fs.rmSync(ud, { recursive: true, force: true })
