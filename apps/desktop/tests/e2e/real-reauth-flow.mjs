import { _electron as electron } from 'playwright'
const resultFile = '/tmp/riftpilot-reauth-result.json'
const app = await electron.launch({ args: ['.'], cwd: '/Users/abd/riftpilot/apps/desktop', env: { ...process.env, NODE_ENV: 'production', RIFTPILOT_API_URL: 'http://127.0.0.1:8787' }, timeout: 30000 })
const page = await app.firstWindow({ timeout: 30000 })
await page.waitForTimeout(5000)
const before = await page.evaluate(async () => (await window.riftpilot.auth.restore())?.user.displayName)
console.log('REAUTH_STARTING', before)
const result = await page.evaluate(async () => {
  try {
    const session = await window.riftpilot.auth.googleSignIn()
    return { ok: true, displayName: session?.user.displayName, hasEmail: Boolean(session?.user.email) }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
})
console.log('REAUTH_RESULT', JSON.stringify(result))
await page.waitForTimeout(1500)
const after = await page.evaluate(async () => { const s = await window.riftpilot.auth.restore(); return { name: s?.user.displayName, sse: (await window.riftpilot.realtime.status()).connected } })
console.log('REAUTH_SESSION', JSON.stringify(after))
if (result.ok) {
  await page.screenshot({ path: '/tmp/real-reauth-success.png', fullPage: true })
  console.log('REAUTH_VISIBLE_HOME', (await page.locator('[data-testid="page-title"]').innerText()) === 'Home')
}
await app.close()
