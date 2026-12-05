import { _electron as electron } from 'playwright'
const app = await electron.launch({ args: ['.'], cwd: '/Users/abd/riftpilot/apps/desktop', env: { ...process.env, NODE_ENV: 'production', RIFTPILOT_API_URL: 'http://127.0.0.1:8787' }, timeout: 30000 })
const page = await app.firstWindow({ timeout: 30000 })
await page.waitForTimeout(7000)
const urls = await page.evaluate(async () => {
  const session = await window.riftpilot.auth.restore()
  const url = session?.user.avatarUrl
  return { url, rendered: Array.from(document.querySelectorAll('img')).filter((img) => img.src === url).length }
})
console.log('AVATAR_SESSION_URL', urls.url)
console.log('AVATAR_SURFACES_WITH_IMAGE', urls.rendered)
await page.screenshot({ path: '/tmp/real-avatar-home-consistent.png', fullPage: true })
await page.getByLabel('Set profile status').click()
await page.waitForTimeout(500)
const menuImage = await page.locator('img').evaluateAll((images, url) => images.filter((image) => image.src === url).length, urls.url)
console.log('AVATAR_WITH_MENU_OPEN', menuImage)
await page.screenshot({ path: '/tmp/real-avatar-corner-menu.png', fullPage: true })
await page.keyboard.press('Escape')
await app.close()
