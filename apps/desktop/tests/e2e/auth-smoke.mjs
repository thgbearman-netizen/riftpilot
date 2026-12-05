import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright'

const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'riftpilot-auth-'))
const app = await electron.launch({
  args: ['.'],
  cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'),
  env: { ...process.env, NODE_ENV: 'production', RIFTPILOT_API_URL: 'http://127.0.0.1:8787', RIFTPILOT_USER_DATA_DIR: userDataDir },
  timeout: 30_000,
})
const page = await app.firstWindow({ timeout: 30_000 })
await page.waitForTimeout(4000)
const text = await page.locator('body').innerText()
console.log('TITLE', await page.title())
console.log('GOOGLE_BUTTON', await page.getByText('Continue with Google', { exact: true }).count())
console.log('HAS_ENV_SETUP', /GOOGLE_CLIENT_ID|RIOT_API_KEY=/.test(text))
console.log('HAS_READY_COPY', /Use your Google account/.test(text))
await page.screenshot({ path: '/tmp/riftpilot-auth.png', fullPage: true })
await app.close()
fs.rmSync(userDataDir, { recursive: true, force: true })
