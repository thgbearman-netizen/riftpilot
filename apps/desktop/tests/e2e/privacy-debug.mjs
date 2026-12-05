import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright'
const session = JSON.parse(fs.readFileSync('/tmp/riftpilot-e2e-session.json', 'utf8'))
const base = session.baseUrl
const alpha = await fetch(`${base}/v1/auth/google`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: 'test:alpha@e2e.riftpilot.test:alpha@e2e.riftpilot.test:E2E Alpha', deviceName: 'privacy debug' }) }).then((r) => r.json())
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'riftpilot-privacy-'))
const app = await electron.launch({ args: ['.'], cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), env: { ...process.env, NODE_ENV: 'production', RIFTPILOT_API_URL: base, RIFTPILOT_E2E: '1', RIFTPILOT_E2E_REFRESH_TOKEN: alpha.refreshToken, RIFTPILOT_USER_DATA_DIR: ud }, timeout: 30000 })
const page = await app.firstWindow()
page.on('console', (msg) => { if (msg.type() === 'error') console.log('CONSOLE', msg.text()) })
page.on('pageerror', (error) => console.log('PAGEERROR', error.message))
await page.waitForTimeout(6500)
await page.evaluate(() => { window.location.hash = '#/settings?tab=privacy' })
await page.waitForTimeout(1500)
console.log('URL', page.url())
const text = await page.locator('body').innerText()
console.log('HAS_CACHE', text.includes('Clear local cache'), 'HAS_SESSIONS', text.includes('Sessions'), 'HAS_CRASH', text.includes('hit a snag'))
console.log(text.slice(-700))
await page.screenshot({ path: '/tmp/privacy-debug.png', fullPage: true })
await app.close(); fs.rmSync(ud, { recursive: true, force: true })
