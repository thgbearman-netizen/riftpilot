import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright'
const session = JSON.parse(fs.readFileSync('/tmp/riftpilot-e2e-session.json', 'utf8'))
const base = session.baseUrl
async function login(idToken) { return fetch(`${base}/v1/auth/google`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken, deviceName: 'Popup audit' }) }).then((r) => r.json()) }
async function api(token, pathname, options = {}) { const r = await fetch(`${base}${pathname}`, { ...options, headers: { authorization: `Bearer ${token}`, ...(options.body ? { 'content-type': 'application/json' } : {}) }, body: options.body ? JSON.stringify(options.body) : undefined }); const text = await r.text(); let body = null; try { body = text ? JSON.parse(text) : null } catch { body = text } return { status: r.status, body } }
const alpha = await login('test:alpha@e2e.riftpilot.test:alpha@e2e.riftpilot.test:E2E Alpha')
const communities = await api(alpha.accessToken, '/v1/communities')
const list = Array.isArray(communities.body) ? communities.body : communities.body.communities
const arcade = list.find((item) => item.name === 'Arcade Testers')
const general = arcade.channels.find((channel) => channel.name === 'general')
let voice = arcade.channels.find((channel) => channel.kind === 'voice')
if (!voice) { const created = await api(alpha.accessToken, `/v1/communities/${arcade.id}/channels`, { method: 'POST', body: { name: 'voice-lab', kind: 'voice', private: false, badge: 'VOICE', badgeColor: 'teal' } }); voice = created.body }
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'riftpilot-popup-'))
const app = await electron.launch({ args: ['.'], cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), env: { ...process.env, NODE_ENV: 'production', RIFTPILOT_API_URL: base, RIFTPILOT_E2E: '1', RIFTPILOT_E2E_REFRESH_TOKEN: alpha.refreshToken, RIFTPILOT_USER_DATA_DIR: ud }, timeout: 30000 })
const page = await app.firstWindow()
page.on('pageerror', (error) => console.log('PAGE_ERROR', error.message))
await page.waitForTimeout(6000)
await page.evaluate(() => { window.location.hash = '#/' })
await page.waitForTimeout(1100)
const shot = async (name) => { await page.waitForTimeout(700); await page.screenshot({ path: `/tmp/audit-${name}.png`, fullPage: true }); console.log('SHOT', name) }
const hash = async (value, wait = 1100) => { await page.evaluate((next) => { window.location.hash = next }, value); await page.waitForTimeout(wait) }

await shot('home')
await page.getByLabel('Open command search').click()
await shot('command-empty')
await page.getByLabel('Search commands').fill('beta')
await shot('command-results')
await page.keyboard.press('Escape')
await page.locator('header').getByLabel(/^Notifications/).click()
await shot('notifications-popover')
await page.keyboard.press('Escape')
await page.getByLabel('Set presence').click()
await shot('presence-menu')
await page.keyboard.press('Escape')
const railStatus = page.getByLabel('Set profile status')
if (await railStatus.count()) { await railStatus.click(); await shot('rail-status'); await page.keyboard.press('Escape') }

await hash('#/friends')
await page.getByText('Add Friend', { exact: true }).click()
await shot('friends-add')
await hash('#/settings?tab=profile')
await shot('settings-profile')
await page.locator('.settings-tabs button').filter({ hasText: 'Appearance' }).click()
await shot('settings-appearance')
await page.locator('.settings-tabs button').filter({ hasText: 'Notifications' }).click()
await shot('settings-notifications')
await page.getByLabel('Preview notification sound').click()
await page.waitForTimeout(300)
await page.locator('.settings-tabs button').filter({ hasText: 'Privacy & account' }).click()
await shot('settings-privacy')

await hash(`#/messages/${session.conversationId}`, 1300)
await page.getByTestId('composer').waitFor({ timeout: 10000 })
await shot('messages')
const welcome = page.getByText('Welcome to the live RiftPilot backend. This is a real SSE message.', { exact: true }).last()
if (await welcome.count()) {
  await welcome.evaluate((element) => { const row = element.closest('[id^="message-"]'); if (row) row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 720, clientY: 420 })) })
  await shot('message-context-menu')
  await page.getByText('Add reaction', { exact: true }).first().click()
  await shot('emoji-picker')
  await page.keyboard.press('Escape')
  await page.getByLabel('Disappearing messages').click()
  await shot('disappearing-menu')
  await page.keyboard.press('Escape')
  await page.getByLabel('Search messages').click()
  await page.getByPlaceholder('Search this conversation').fill('queue')
  await shot('message-search')
  await page.getByLabel('Search messages').click()
}
const fileInput = page.locator('input[type="file"][accept*="image"]').first()
if (await fileInput.count()) {
  await fileInput.setInputFiles('/Users/abd/riftpilot/apps/server/scripts/fixtures/avatars/user-1.png')
  await page.waitForTimeout(1000)
  await shot('message-attachment-draft')
  const send = page.getByRole('button', { name: 'Send message' })
  if (await send.count()) { await send.click(); await page.waitForTimeout(1500) }
  const media = page.locator('.messages-media-grid button').first()
  if (await media.count()) { await media.click(); await shot('shared-media-preview'); await page.keyboard.press('Escape') }
}

await hash(`#/communities/${arcade.id}/${general.id}`, 1200)
await shot('community')
const channelRow = page.getByText('general', { exact: true }).last()
if (await channelRow.count()) {
  await channelRow.evaluate((element) => element.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 180, clientY: 300 })))
  await shot('channel-context-menu')
  await page.keyboard.press('Escape')
}
await hash(`#/communities/${arcade.id}/${general.id}?settings=1`, 1200)
await shot('channel-settings')
await page.keyboard.press('Escape')
const moderation = page.getByRole('button', { name: 'Moderation', exact: true })
if (await moderation.count()) { await moderation.click(); await shot('moderation'); await page.keyboard.press('Escape') }
await hash('#/communities?create=1')
await shot('create-community')
await page.keyboard.press('Escape')
await hash(`#/communities/${arcade.id}/${voice.id}`, 1200)
await shot('voice-idle')

try { await page.setViewportSize({ width: 760, height: 900 }) } catch {}
await hash(`#/messages/${session.conversationId}`, 1200)
await page.getByTestId('composer').waitFor({ timeout: 10000 })
const details = page.getByRole('button', { name: 'Conversation details', exact: true })
if (await details.count()) { await details.click(); await shot('mobile-conversation-details'); await page.getByLabel('Close conversation details').last().click() }
await hash(`#/communities/${arcade.id}/${general.id}`, 1200)
await shot('mobile-community-channels')
await hash('#/settings?tab=notifications', 1000)
await shot('mobile-settings')
await app.close()
fs.rmSync(ud, { recursive: true, force: true })
console.log('POPUP_AUDIT_DONE')
