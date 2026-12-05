import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright'
const session = JSON.parse(fs.readFileSync('/tmp/riftpilot-e2e-session.json', 'utf8'))
const base = session.baseUrl
async function login(idToken) {
  return fetch(`${base}/v1/auth/google`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken, deviceName: 'Voice E2E' }) }).then((r) => r.json())
}
const alpha = await login('test:alpha@e2e.riftpilot.test:alpha@e2e.riftpilot.test:E2E Alpha')
const beta = await login('test:beta@e2e.riftpilot.test:beta@e2e.riftpilot.test:E2E Beta')
const communities = await fetch(`${base}/v1/communities`, { headers: { authorization: `Bearer ${alpha.accessToken}` } }).then((r) => r.json())
const list = Array.isArray(communities) ? communities : (communities.communities ?? [])
const community = list.find((item) => item.name === 'Arcade Testers')
const channel = await fetch(`${base}/v1/communities/${community.id}/channels`, { method: 'POST', headers: { authorization: `Bearer ${alpha.accessToken}`, 'content-type': 'application/json' }, body: JSON.stringify({ name: `Voice E2E ${Date.now() % 100000}`, kind: 'voice' }) }).then((r) => r.json())
console.log('VOICE_CHANNEL', channel.id)
const cwd = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
async function launch(auth, label) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), `riftpilot-voice-${label}-`))
  const app = await electron.launch({ args: ['.'], cwd, env: { ...process.env, NODE_ENV: 'production', RIFTPILOT_API_URL: base, RIFTPILOT_E2E: '1', RIFTPILOT_E2E_REFRESH_TOKEN: auth.refreshToken, RIFTPILOT_USER_DATA_DIR: userDataDir }, timeout: 30000 })
  const page = await app.firstWindow({ timeout: 30000 })
  await page.waitForTimeout(6000)
  await page.evaluate(() => { window.__audioPlays = []; const original = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function (...args) { window.__audioPlays.push({ src: this.src || '', object: Boolean(this.srcObject), at: Date.now() }); return original.apply(this, args) } })
  return { app, page, userDataDir }
}
const a = await launch(alpha, 'alpha')
const b = await launch(beta, 'beta')
const route = `#/communities/${community.id}/${channel.id}`
for (const client of [a, b]) {
  await client.page.evaluate((next) => { window.location.hash = next }, route)
  await client.page.waitForTimeout(1200)
}
await a.page.getByRole('button', { name: /Join voice/i }).waitFor({ timeout: 10000 })
await b.page.getByRole('button', { name: /Join voice/i }).waitFor({ timeout: 10000 })
console.log('VOICE_ROOMS_VISIBLE', true)
await a.page.getByRole('button', { name: /Join voice/i }).click()
await a.page.waitForTimeout(1500)
await b.page.getByRole('button', { name: /Join voice/i }).click()
await b.page.waitForTimeout(1200)
console.log('A_JOINED', (await a.page.getByRole('button', { name: /Mute/i }).count()) > 0)
console.log('B_JOINED', (await b.page.getByRole('button', { name: /Mute/i }).count()) > 0)
await a.page.waitForTimeout(2500)
console.log('A_MICROPHONE_LIVE', (await a.page.getByRole('button', { name: 'Mute', exact: true }).count()) > 0)
console.log('B_MICROPHONE_LIVE', (await b.page.getByRole('button', { name: 'Mute', exact: true }).count()) > 0)
const remoteTracks = await a.page.evaluate(() => Array.from(document.querySelectorAll('audio')).flatMap((element) => { const stream = element.srcObject; return stream instanceof MediaStream ? stream.getAudioTracks().map((track) => ({ enabled: track.enabled, state: track.readyState })) : [] }))
console.log('A_REMOTE_AUDIO_LIVE', remoteTracks.some((track) => track.enabled && track.state === 'live'))
await a.page.waitForTimeout(3500)
const aText = await a.page.locator('body').innerText()
const bText = await b.page.locator('body').innerText()
console.log('A_SEES_B', aText.includes('E2E Beta'))
console.log('B_SEES_A', bText.includes('E2E Alpha'))
console.log('A_CONNECTED', /connected/i.test(aText))
console.log('B_CONNECTED', /connected/i.test(bText))
console.log('A_AUDIO_ELEMENTS', await a.page.locator('audio').count())
const aPlays = await a.page.evaluate(() => window.__audioPlays)
const bPlays = await b.page.evaluate(() => window.__audioPlays)
console.log('A_AUDIO_PLAYS', JSON.stringify(aPlays))
console.log('B_AUDIO_PLAYS', JSON.stringify(bPlays))
const joinRingPlayed = [...aPlays, ...bPlays].some((item) => String(item.src ?? '').includes('call-ring'))
const notificationCueInCall = [...aPlays, ...bPlays].some((item) => String(item.src ?? '').includes('notification-incoming'))
console.log('VOICE_JOIN_RING_PLAYED', joinRingPlayed)
console.log('NOTIFICATION_CUE_IN_CALL', notificationCueInCall)
if (!joinRingPlayed || notificationCueInCall) process.exitCode = 1
console.log('B_AUDIO_ELEMENTS', await b.page.locator('audio').count())
await a.page.screenshot({ path: '/tmp/riftpilot-voice-alpha.png', fullPage: true })
await b.page.screenshot({ path: '/tmp/riftpilot-voice-beta.png', fullPage: true })
console.log('A_MIC_BUTTON', await a.page.getByRole('button', { name: /Mute/i }).count())
await a.page.getByRole('button', { name: /Leave/i }).click()
await b.page.getByRole('button', { name: /Leave/i }).click()
await a.page.waitForTimeout(600)
console.log('A_LEFT', !/In voice/.test(await a.page.locator('body').innerText()))
await a.app.close(); await b.app.close()
fs.rmSync(a.userDataDir, { recursive: true, force: true }); fs.rmSync(b.userDataDir, { recursive: true, force: true })
