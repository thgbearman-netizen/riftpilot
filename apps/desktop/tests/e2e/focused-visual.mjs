import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright'
const session = JSON.parse(fs.readFileSync('/tmp/riftpilot-e2e-session.json', 'utf8'))
const base = session.baseUrl
const alpha = await fetch(`${base}/v1/auth/google`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: 'test:alpha@e2e.riftpilot.test:alpha@e2e.riftpilot.test:E2E Alpha', deviceName: 'Focused visual' }) }).then((r) => r.json())
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'riftpilot-focused-'))
const app = await electron.launch({ args: ['.'], cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), env: { ...process.env, NODE_ENV: 'production', RIFTPILOT_API_URL: base, RIFTPILOT_E2E: '1', RIFTPILOT_E2E_REFRESH_TOKEN: alpha.refreshToken, RIFTPILOT_USER_DATA_DIR: ud }, timeout: 30000 })
const page = await app.firstWindow()
await page.waitForTimeout(6500)
for (const [width, height, label] of [[1440, 900, 'wide'], [1024, 850, '1024'], [760, 900, '760']]) {
  await page.setViewportSize({ width, height })
  await page.evaluate(() => { window.location.hash = '#/' })
  await page.waitForTimeout(450)
  await page.locator('aside').first().screenshot({ path: `/tmp/focused-navrail-${label}.png` })
  await page.locator('header').getByLabel(/Notifications/).click()
  await page.waitForTimeout(350)
  await page.locator('.notification-panel').screenshot({ path: `/tmp/focused-notifications-${label}.png` })
  await page.keyboard.press('Escape')
  await page.evaluate(() => { window.location.hash = '#/client' })
  await page.waitForTimeout(650)
  await page.locator('main').screenshot({ path: `/tmp/focused-client-${label}.png` })
  console.log(`FOCUSED_${label.toUpperCase()}_OVERFLOW`, await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1))
}
await page.getByLabel('Set profile status').click()
await page.waitForTimeout(400)
await page.locator('[data-radix-menu-content]').screenshot({ path: '/tmp/focused-status-menu.png' })
await app.close(); fs.rmSync(ud, { recursive: true, force: true })
