import { _electron as electron } from 'playwright'
const app = await electron.launch({ args: ['.'], cwd: '/Users/abd/riftpilot/apps/desktop', env: { ...process.env, NODE_ENV: 'production', RIFTPILOT_API_URL: 'http://127.0.0.1:8787' }, timeout: 30000 })
const page = await app.firstWindow({ timeout: 30000 })
await page.waitForTimeout(6500)
const result = await page.evaluate(async () => {
  const session = await window.riftpilot.auth.restore()
  return { name: session?.user.displayName, email: Boolean(session?.user.email), avatar: Boolean(session?.user.avatarUrl), sse: (await window.riftpilot.realtime.status()).connected, title: document.querySelector('[data-testid="page-title"]')?.textContent }
})
console.log('REAL_SESSION_AFTER_RESTART', JSON.stringify(result))
await page.screenshot({ path: '/tmp/real-session-restored-final.png', fullPage: true })
await app.close()
