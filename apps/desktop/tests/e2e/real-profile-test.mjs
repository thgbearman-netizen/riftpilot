import { _electron as electron } from 'playwright'
const app = await electron.launch({ args: ['.'], cwd: '/Users/abd/riftpilot/apps/desktop', env: { ...process.env, NODE_ENV: 'production', RIFTPILOT_API_URL: 'http://127.0.0.1:8787' }, timeout: 30000 })
const page = await app.firstWindow({ timeout: 30000 })
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
await page.waitForTimeout(6500)
const initial = await page.evaluate(async () => {
  const session = await window.riftpilot.auth.restore()
  const [friends, conversations, communities, requests, bridge, realtime] = await Promise.all([
    window.riftpilot.social.friends(),
    window.riftpilot.social.allConversations(),
    window.riftpilot.social.communities(),
    window.riftpilot.social.requests(),
    window.riftpilot.bridge.state(),
    window.riftpilot.realtime.status(),
  ])
  return {
    displayName: session?.user.displayName,
    hasEmail: Boolean(session?.user.email),
    bio: session?.user.bio ?? '',
    customStatus: session?.user.customStatus ?? '',
    userIdPrefix: session?.user.id.slice(0, 8),
    friends: friends.length,
    conversations: conversations.length,
    communities: communities.length,
    requests: requests.length,
    sse: realtime.connected,
    api: bridge.api.ok,
  }
})
console.log('REAL_API_SUMMARY', JSON.stringify(initial))
await page.evaluate(() => { window.location.hash = '#/settings?tab=profile' })
await page.waitForTimeout(1200)
const fileInput = page.locator('input[type=file]').first()
await fileInput.setInputFiles('/tmp/riftpilot-profile-avatar.png')
await page.waitForTimeout(2500)
const avatarUrl = await page.locator('img[src*="/uploads/avatars/"]').first().getAttribute('src').catch(() => null)
console.log('REAL_AVATAR_UPDATED', Boolean(avatarUrl))
await page.screenshot({ path: '/tmp/real-profile-avatar.png', fullPage: true })
const testBio = `Profile API check ${Date.now()}`
const bio = page.locator('textarea').first()
await bio.fill(testBio)
await page.getByRole('button', { name: 'Save', exact: true }).first().click()
await page.waitForTimeout(1800)
const savedBio = await page.evaluate(async () => (await window.riftpilot.auth.restore())?.user.bio)
console.log('REAL_PROFILE_SAVED', savedBio === testBio)
await page.reload()
await page.waitForTimeout(5000)
const persistedBio = await page.evaluate(async () => (await window.riftpilot.auth.restore())?.user.bio)
console.log('REAL_PROFILE_PERSISTED', persistedBio === testBio)
await page.evaluate(() => { window.location.hash = '#/settings?tab=profile' })
await page.waitForTimeout(1000)
await page.locator('textarea').first().fill(initial.bio)
await page.getByRole('button', { name: 'Save', exact: true }).first().click()
await page.waitForTimeout(1600)
const restoredBio = await page.evaluate(async () => (await window.riftpilot.auth.restore())?.user.bio)
console.log('REAL_PROFILE_RESTORED', restoredBio === initial.bio)
await page.screenshot({ path: '/tmp/real-profile-final.png', fullPage: true })
console.log('REAL_PAGE_ERRORS', errors.slice(0, 5).join(' | ') || 'none')
await app.close()
