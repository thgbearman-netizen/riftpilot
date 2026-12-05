import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright'
const session = JSON.parse(fs.readFileSync('/tmp/riftpilot-e2e-session.json', 'utf8'))
const base = session.baseUrl
async function login(idToken) { return fetch(`${base}/v1/auth/google`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken, deviceName: 'UI layout' }) }).then((r) => r.json()) }
async function api(token, pathname, options = {}) { const r = await fetch(`${base}${pathname}`, { ...options, headers: { authorization: `Bearer ${token}`, ...(options.body ? { 'content-type': 'application/json' } : {}) }, body: options.body ? JSON.stringify(options.body) : undefined }); const text = await r.text(); let body = null; try { body = text ? JSON.parse(text) : null } catch { body = text } return { status: r.status, body } }
const alpha = await login('test:alpha@e2e.riftpilot.test:alpha@e2e.riftpilot.test:E2E Alpha')
const communities = await api(alpha.accessToken, '/v1/communities')
const list = Array.isArray(communities.body) ? communities.body : communities.body.communities
const arcade = list.find((item) => item.name === 'Arcade Testers')
const general = arcade.channels.find((channel) => channel.name === 'general')
let voice = arcade.channels.find((channel) => channel.kind === 'voice')
if (!voice) { const created = await api(alpha.accessToken, `/v1/communities/${arcade.id}/channels`, { method: 'POST', body: { name: 'voice-lab', kind: 'voice', private: false, badge: 'LIVE', badgeColor: 'teal' } }); voice = created.body }
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'riftpilot-ui-layout-'))
const app = await electron.launch({ args: ['.'], cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), env: { ...process.env, NODE_ENV: 'production', RIFTPILOT_API_URL: base, RIFTPILOT_E2E: '1', RIFTPILOT_E2E_REFRESH_TOKEN: alpha.refreshToken, RIFTPILOT_USER_DATA_DIR: ud }, timeout: 30000 })
const page = await app.firstWindow()
await page.waitForTimeout(6000)
await page.evaluate(() => { window.__audioPlays = 0; const original = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function (...args) { window.__audioPlays += 1; return original.apply(this, args) } })
await page.screenshot({ path: '/tmp/ui-home-wide.png', fullPage: true })
try { await page.setViewportSize({ width: 1024, height: 850 }) } catch {}
await page.waitForTimeout(500)
await page.screenshot({ path: '/tmp/ui-home-1024.png', fullPage: true })
await page.evaluate((hash) => { window.location.hash = hash }, `#/messages/${session.conversationId}`)
await page.getByTestId('composer').waitFor({ timeout: 10000 })
await page.waitForTimeout(800)
await page.screenshot({ path: '/tmp/ui-messages-1024.png', fullPage: true })
await page.evaluate((hash) => { window.location.hash = hash }, `#/settings?tab=notifications`)
await page.waitForTimeout(900)
await page.getByLabel('Preview notification sound').click()
await page.waitForTimeout(500)
console.log('AUDIO_PREVIEW_PLAYED', await page.evaluate(() => window.__audioPlays > 0))
await page.screenshot({ path: '/tmp/ui-settings-1024.png', fullPage: true })
await page.setViewportSize({ width: 760, height: 900 })
await page.evaluate((hash) => { window.location.hash = hash }, '#/')
await page.waitForTimeout(900)
await page.screenshot({ path: '/tmp/ui-home-760.png', fullPage: true })
await page.evaluate((hash) => { window.location.hash = hash }, `#/communities/${arcade.id}/${general.id}`)
await page.getByTestId('composer').waitFor({ timeout: 10000 })
await page.waitForTimeout(900)
await page.screenshot({ path: '/tmp/ui-community-760.png', fullPage: true })
await page.evaluate((hash) => { window.location.hash = hash }, `#/communities/${arcade.id}/${voice.id}`)
await page.waitForTimeout(1200)
await page.screenshot({ path: '/tmp/ui-voice-760.png', fullPage: true })
await page.evaluate(() => { window.location.hash = '#/client' })
await page.waitForTimeout(900)
const clientOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
console.log('CLIENT_760_OVERFLOW', clientOverflow)
await page.screenshot({ path: '/tmp/ui-client-760.png', fullPage: true })
await page.evaluate(() => { window.location.hash = '#/settings/diagnostics' })
await page.waitForTimeout(900)
const diagnosticsOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
console.log('DIAGNOSTICS_760_OVERFLOW', diagnosticsOverflow)
await page.screenshot({ path: '/tmp/ui-diagnostics-760.png', fullPage: true })
await app.close()
fs.rmSync(ud, { recursive: true, force: true })
console.log('LAYOUT_SHOTS_DONE')
