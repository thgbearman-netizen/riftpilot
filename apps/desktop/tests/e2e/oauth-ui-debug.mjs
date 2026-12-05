import { _electron as electron } from 'playwright'
const app = await electron.launch({ args: ['.'], cwd: '/Users/abd/riftpilot/apps/desktop', env: { ...process.env, NODE_ENV: 'production', RIFTPILOT_API_URL: 'http://127.0.0.1:8787' }, timeout: 30000 })
const page = await app.firstWindow(); await page.waitForTimeout(7000)
console.log('URL', page.url())
console.log('BODY', (await page.locator('body').innerText()).slice(0,500))
console.log('BUTTONS', await page.getByRole('button').allInnerTexts())
console.log('TITLES', await page.getByTestId('page-title').count())
await app.close()
