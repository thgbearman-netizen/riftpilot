import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright'
const session = JSON.parse(fs.readFileSync('/tmp/riftpilot-e2e-session.json', 'utf8'))
const base = session.baseUrl
const alpha = await fetch(`${base}/v1/auth/google`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: 'test:alpha@e2e.riftpilot.test:alpha@e2e.riftpilot.test:E2E Alpha', deviceName: 'settings debug' }) }).then((r) => r.json())
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'riftpilot-settingsdebug-'))
const app = await electron.launch({ args: ['.'], cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), env: { ...process.env, NODE_ENV: 'production', RIFTPILOT_API_URL: base, RIFTPILOT_E2E: '1', RIFTPILOT_E2E_REFRESH_TOKEN: alpha.refreshToken, RIFTPILOT_USER_DATA_DIR: ud }, timeout: 30000 })
const page = await app.firstWindow()
page.on('console', (msg) => { if (msg.type() === 'error') console.log('CONSOLE', msg.text()) })
page.on('pageerror', (error) => console.log('PAGEERROR', error.message))
const go = async (tab) => { await page.evaluate((value) => { window.location.hash = `#/settings?tab=${value}` }, tab); await page.waitForTimeout(1300); console.log('GO', tab, page.url(), 'SWITCHES', await page.locator('button[role=switch]').count(), 'CRASH', (await page.locator('body').innerText()).includes('hit a snag')) }
await page.waitForTimeout(6000)
await go('notifications')
let sw = page.locator('button[role=switch]'); await sw.nth(0).click(); await sw.nth(1).click(); await sw.nth(2).click(); await page.getByRole('button',{name:'Save',exact:true}).click(); await page.waitForTimeout(1000)
await go('appearance')
sw = page.locator('button[role=switch]'); await sw.nth(0).click(); await sw.nth(1).click(); await page.locator('select').selectOption('rift-dark'); await page.getByRole('button',{name:'Save',exact:true}).click(); await page.waitForTimeout(1000)
await go('privacy')
console.log('BODY_TAIL', (await page.locator('body').innerText()).slice(-900))
await page.screenshot({ path: '/tmp/settings-debug2.png', fullPage: true })
await app.close(); fs.rmSync(ud,{recursive:true,force:true})
