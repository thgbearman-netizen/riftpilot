import { _electron as electron } from 'playwright'
const app = await electron.launch({ args: ['.'], cwd: '/Users/abd/riftpilot/apps/desktop', env: { ...process.env, NODE_ENV: 'production', RIFTPILOT_API_URL: 'http://127.0.0.1:8787' }, timeout: 30000 })
const page = await app.firstWindow({ timeout: 30000 })
await page.waitForTimeout(6500)
await page.screenshot({ path: '/tmp/real-home-final.png', fullPage: true })
await page.evaluate(() => { window.location.hash = '#/settings?tab=profile' })
await page.waitForTimeout(1200)
await page.screenshot({ path: '/tmp/real-profile-final2.png', fullPage: true })
await app.close()
