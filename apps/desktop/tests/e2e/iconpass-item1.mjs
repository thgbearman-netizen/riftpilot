import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright'
const session = JSON.parse(fs.readFileSync('/tmp/riftpilot-e2e-session.json', 'utf8'))
const base = session.baseUrl
const alpha = await fetch(`${base}/v1/auth/google`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: 'test:alpha@e2e.riftpilot.test:alpha@e2e.riftpilot.test:E2E Alpha', deviceName: 'Icon pass item 1' }) }).then((r) => r.json())
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'riftpilot-iconpass-'))
const app = await electron.launch({ args: ['.'], cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), env: { ...process.env, NODE_ENV: 'production', RIFTPILOT_API_URL: base, RIFTPILOT_E2E: '1', RIFTPILOT_E2E_REFRESH_TOKEN: alpha.refreshToken, RIFTPILOT_USER_DATA_DIR: ud }, timeout: 30000 })
const page = await app.firstWindow()
await page.waitForTimeout(6500)
for (const [width, height, label] of [[1440, 900, 'wide'], [1024, 850, '1024'], [760, 900, '760']]) {
  await page.setViewportSize({ width, height })
  await page.evaluate(() => { window.location.hash = '#/' })
  await page.waitForTimeout(700)
  await page.screenshot({ path: `/tmp/iconpass-item1-home-${label}.png`, fullPage: true })
  await page.locator('header').getByLabel(/Notifications/).click()
  await page.waitForTimeout(450)
  await page.screenshot({ path: `/tmp/iconpass-item1-notifications-${label}.png`, fullPage: true })
  await page.keyboard.press('Escape')
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  console.log(`LAYOUT_${label.toUpperCase()}_OVERFLOW`, overflow)
}
const icons = await page.locator('svg').evaluateAll((nodes) => nodes.length)
console.log('ICON_COUNT', icons)
await app.close(); fs.rmSync(ud, { recursive: true, force: true })
