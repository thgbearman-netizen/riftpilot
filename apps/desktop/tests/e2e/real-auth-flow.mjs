import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright'
const cwd = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'riftpilot-real-auth-'))
const resultFile = '/tmp/riftpilot-real-auth-result.json'
const write = (value) => fs.writeFileSync(resultFile, JSON.stringify({ at: new Date().toISOString(), ...value }))
write({ status: 'starting' })
const app = await electron.launch({
  args: ['.'],
  cwd,
  env: { ...process.env, NODE_ENV: 'production', RIFTPILOT_API_URL: 'http://127.0.0.1:8787', RIFTPILOT_USER_DATA_DIR: userDataDir },
  timeout: 30000,
})
const page = await app.firstWindow({ timeout: 30000 })
await page.waitForTimeout(5000)
const google = page.getByRole('button', { name: /Continue with Google/i })
if (!(await google.count())) {
  write({ status: 'no_google_button', signedIn: /Home|Welcome back/.test(await page.locator('body').innerText()) })
  await app.close()
  process.exit(0)
}
write({ status: 'waiting_for_google_consent' })
await google.click()
try {
  await page.waitForFunction(() => document.querySelector('[data-testid="page-title"]')?.textContent === 'Home', null, { timeout: 300000 })
  const session = await page.evaluate(async () => {
    const value = await window.riftpilot.auth.restore()
    return value ? { userId: value.user.id, displayName: value.user.displayName, hasEmail: Boolean(value.user.email) } : null
  })
  write({ status: 'session_assigned', userIdPrefix: session?.userId?.slice(0, 8), displayName: session?.displayName, hasEmail: session?.hasEmail })
  await page.screenshot({ path: '/tmp/riftpilot-real-auth-home.png', fullPage: true })
  await page.reload()
  await page.waitForFunction(() => document.querySelector('[data-testid="page-title"]')?.textContent === 'Home', null, { timeout: 30000 })
  write({ status: 'session_restored', userIdPrefix: session?.userId?.slice(0, 8), displayName: session?.displayName })
  await page.waitForTimeout(10 * 60 * 1000)
  await app.close()
  write({ status: 'closed_after_wait', userIdPrefix: session?.userId?.slice(0, 8) })
} catch (error) {
  write({ status: 'not_completed', error: error instanceof Error ? error.message : String(error) })
  try { await page.screenshot({ path: '/tmp/riftpilot-real-auth-error.png', fullPage: true }) } catch {}
  await app.close()
}
fs.rmSync(userDataDir, { recursive: true, force: true })
