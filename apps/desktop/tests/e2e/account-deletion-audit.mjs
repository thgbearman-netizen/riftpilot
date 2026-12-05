import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright'
const session = JSON.parse(fs.readFileSync('/tmp/riftpilot-e2e-session.json', 'utf8'))
const base = session.baseUrl
const email = `delete-audit-${Date.now()}@e2e.riftpilot.test`
async function login() {
  return fetch(`${base}/v1/auth/google`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: `test:${email}:${email}:Delete Audit`, deviceName: 'Deletion audit' }) }).then((r) => r.json())
}
const initial = await login()
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'riftpilot-delete-'))
const app = await electron.launch({ args: ['.'], cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), env: { ...process.env, NODE_ENV: 'production', RIFTPILOT_API_URL: base, RIFTPILOT_E2E: '1', RIFTPILOT_E2E_REFRESH_TOKEN: initial.refreshToken, RIFTPILOT_USER_DATA_DIR: ud }, timeout: 30000 })
const page = await app.firstWindow()
await page.waitForTimeout(6000)
await page.evaluate(() => { window.location.hash = '#/settings?tab=privacy' })
await page.waitForTimeout(1200)
const fresh = await login()
const me = async (token) => fetch(`${base}/v1/me`, { headers: { authorization: `Bearer ${token}` } }).then((r) => r.status)
console.log('DELETE_CANCEL_PATH', await me(fresh.accessToken) === 200)
await page.getByRole('button', { name: 'Delete my account' }).click()
const confirm = page.getByPlaceholder('Type DELETE to confirm')
await confirm.fill('NO')
console.log('DELETE_REQUIRES_DELETE_WORD', await page.getByRole('button', { name: 'Delete permanently' }).isDisabled())
await page.getByRole('button', { name: 'Cancel', exact: true }).click()
console.log('DELETE_CANCEL_NO_CHANGE', await me(fresh.accessToken) === 200)
await page.getByRole('button', { name: 'Delete my account' }).click()
await confirm.fill('DELETE')
await page.getByRole('button', { name: 'Delete permanently' }).click()
await page.waitForTimeout(2200)
const body = await page.locator('body').innerText()
console.log('DELETE_UI_SIGNED_OUT', /Continue with Google|Sign in with Google|Sign in/i.test(body) && !body.includes('Delete my account'))
console.log('DELETE_SESSION_REJECTED', await me(fresh.accessToken) === 401)
const refresh = await fetch(`${base}/v1/auth/refresh`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken: fresh.refreshToken }) })
console.log('DELETE_REFRESH_REJECTED', refresh.status === 401)
await app.close()
fs.rmSync(ud, { recursive: true, force: true })
