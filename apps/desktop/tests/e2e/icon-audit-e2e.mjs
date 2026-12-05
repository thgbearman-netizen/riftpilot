import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright'
const session = JSON.parse(fs.readFileSync('/tmp/riftpilot-e2e-session.json', 'utf8'))
const base = session.baseUrl
async function login(idToken) { return fetch(`${base}/v1/auth/google`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken, deviceName: 'Icon audit' }) }).then((r) => r.json()) }
const alpha = await login('test:alpha@e2e.riftpilot.test:alpha@e2e.riftpilot.test:E2E Alpha')
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'riftpilot-icons-'))
const app = await electron.launch({ args: ['.'], cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), env: { ...process.env, NODE_ENV: 'production', RIFTPILOT_API_URL: base, RIFTPILOT_E2E: '1', RIFTPILOT_E2E_REFRESH_TOKEN: alpha.refreshToken, RIFTPILOT_USER_DATA_DIR: ud }, timeout: 30000 })
const page = await app.firstWindow()
await page.waitForTimeout(6500)
await page.screenshot({ path: '/tmp/icons-home-e2e.png', fullPage: true })
await page.locator('header').getByLabel(/Notifications/).click()
await page.waitForTimeout(500)
await page.screenshot({ path: '/tmp/icons-notifications-e2e.png', fullPage: true })
await page.keyboard.press('Escape')
const labels = await page.getByRole('button').evaluateAll((buttons) => buttons.map((button) => button.innerText.trim()).filter(Boolean).filter((text) => /direct messages|friends|view all|communities/i.test(text)).slice(0, 12))
console.log('BUTTON_LABELS', JSON.stringify(labels))
await app.close()
fs.rmSync(ud, { recursive: true, force: true })
