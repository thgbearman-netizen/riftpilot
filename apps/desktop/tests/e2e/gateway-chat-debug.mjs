import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright'
const session = JSON.parse(fs.readFileSync('/tmp/riftpilot-e2e-session.json', 'utf8'))
const base = session.baseUrl
const login = (idToken) => fetch(`${base}/v1/auth/google`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken, deviceName: 'debug' }) }).then((r) => r.json())
const api = (token, pathname, options = {}) => fetch(`${base}${pathname}`, { ...options, headers: { authorization: `Bearer ${token}`, ...(options.body ? { 'content-type': 'application/json' } : {}) }, body: options.body ? JSON.stringify(options.body) : undefined }).then(async (r) => ({ status: r.status, body: await r.text() }))
const a = await login('test:alpha@e2e.riftpilot.test:alpha@e2e.riftpilot.test:E2E Alpha')
const communities = await api(a.accessToken, '/v1/communities')
const arcade = JSON.parse(communities.body).find((x) => x.name === 'Arcade Testers')
const general = arcade.channels.find((x) => x.name === 'general')
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'riftpilot-gwdebug-'))
const app = await electron.launch({ args: ['.'], cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), env: { ...process.env, NODE_ENV: 'production', RIFTPILOT_API_URL: base, RIFTPILOT_E2E: '1', RIFTPILOT_E2E_REFRESH_TOKEN: a.refreshToken, RIFTPILOT_USER_DATA_DIR: ud }, timeout: 30000 })
const page = await app.firstWindow()
page.on('console', (msg) => console.log('CONSOLE', msg.type(), msg.text()))
page.on('pageerror', (err) => console.log('PAGEERROR', err.message))
await page.waitForTimeout(6500)
await page.evaluate((hash) => { window.location.hash = hash }, `#/communities/${arcade.id}/${general.id}`)
await page.getByTestId('composer').waitFor({ timeout: 12000 })
console.log('STATUS', await page.evaluate(async () => window.riftpilot.realtime.status()))
const text = `DEBUG ${Date.now()}`
await page.getByTestId('composer').fill(text)
await page.getByTestId('composer').press('Enter')
await page.waitForTimeout(1800)
console.log('HAS_MESSAGE', (await page.locator('body').innerText()).includes(text))
console.log('STATUS2', await page.evaluate(async () => window.riftpilot.realtime.status()))
await page.screenshot({ path: '/tmp/gateway-chat-debug.png', fullPage: true })
await app.close(); fs.rmSync(ud, { recursive: true, force: true })
