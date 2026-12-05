import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright'

const session = JSON.parse(fs.readFileSync('/tmp/riftpilot-e2e-session.json', 'utf8'))
const loginResponse = await fetch(`${session.baseUrl}/v1/auth/google`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ idToken: 'test:alpha@e2e.riftpilot.test:alpha@e2e.riftpilot.test:E2E Alpha', deviceName: 'Playwright E2E' }),
})
if (!loginResponse.ok) throw new Error(`E2E login failed: ${loginResponse.status} ${await loginResponse.text()}`)
const auth = await loginResponse.json()
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'riftpilot-e2e-'))
const logs = []
const app = await electron.launch({
  args: ['.'],
  cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'),
  env: {
    ...process.env,
    NODE_ENV: 'production',
    RIFTPILOT_API_URL: session.baseUrl,
    RIFTPILOT_E2E: '1',
    RIFTPILOT_E2E_REFRESH_TOKEN: auth.refreshToken,
    RIFTPILOT_USER_DATA_DIR: userDataDir,
  },
  timeout: 30_000,
})
app.process().stderr?.on('data', (chunk) => logs.push(`[stderr] ${chunk.toString()}`))
app.process().stdout?.on('data', (chunk) => logs.push(`[stdout] ${chunk.toString()}`))
const page = await app.firstWindow({ timeout: 30_000 })
page.on('console', (message) => { if (message.type() === 'error') logs.push(`[console:error] ${message.text()}`) })
page.on('pageerror', (error) => logs.push(`[pageerror] ${error.message}`))

async function gotoTabHash(hash) {
  await page.evaluate((next) => { window.location.hash = next }, hash)
  await page.waitForTimeout(900)
}

await page.waitForTimeout(6500)
let text = await page.locator('body').innerText()
console.log('HOME_TITLE', await page.title())
console.log('HOME_HAS_ALPHA', text.includes('E2E Alpha'))
console.log('HOME_HAS_DEMO_COPY', /demo identity|demo circle|Simulated/i.test(text))
await page.getByLabel('Set presence').click()
await page.getByText('Do not disturb', { exact: true }).click()
await page.waitForTimeout(700)
console.log('PRESENCE_MENU', (await page.evaluate(async () => (await window.riftpilot.auth.restore()).user.status)) === 'dnd')
await page.getByLabel('Set presence').click()
await page.getByRole('menu', { name: 'Set presence' }).getByText('Online', { exact: true }).click()
await page.waitForTimeout(500)
console.log('SSE_STATUS', await page.evaluate(async () => (await window.riftpilot.realtime.status()).connected))
const cacheKeys = await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('riftpilot.cache.')).length)
console.log('SESSION_CACHE_STORED', cacheKeys > 0)
console.log('AVATAR_UPLOADED_IN_UI', await page.locator('img[src*="/uploads/avatars/"]').count())
await page.screenshot({ path: '/tmp/riftpilot-home.png', fullPage: true })

await page.locator('button[aria-label="Friends"]').click()
await page.waitForTimeout(1800)
text = await page.locator('body').innerText()
console.log('FRIENDS_PAGE', /SOCIAL/.test(text) && text.includes('E2E Beta'))
console.log('FRIENDS_AVATAR_IMAGES', await page.locator('img[src*="/uploads/avatars/"]').count())
await page.screenshot({ path: '/tmp/riftpilot-friends.png', fullPage: true })

await page.locator('button[aria-label="Direct Messages"]').click()
await page.waitForTimeout(1400)
const dmText = await page.locator('body').innerText()
console.log('DM_PAGE', dmText.toLowerCase().includes('direct messages'))
console.log('DM_EXCLUDES_CHANNELS', !dmText.includes('#looking-for-group'))
const dmsDebug = await page.evaluate(() => window.riftpilot.social.directMessages().catch((error) => ({ error: String(error) })))
console.log('DM_DATA', JSON.stringify(dmsDebug).slice(0, 800))
await page.screenshot({ path: '/tmp/riftpilot-dm-list.png', fullPage: true })

await page.locator('[data-participant-name="E2E Beta"]').first().waitFor({ timeout: 12000 })
await page.locator('[data-participant-name="E2E Beta"]').first().click()
await page.getByTestId('composer').waitFor({ timeout: 12000 })
await page.waitForTimeout(800)
let messageText = await page.locator('body').innerText()
console.log('DM_HAS_SEEDED_MESSAGE', messageText.includes('Welcome to the live RiftPilot backend'))
const sendButton = page.getByRole('button', { name: 'Send message' })
console.log('EMPTY_SEND_HIDDEN', (await sendButton.count()) === 0)
const betaLiveLogin = await fetch(`${session.baseUrl}/v1/auth/google`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: 'test:beta@e2e.riftpilot.test:beta@e2e.riftpilot.test:E2E Beta', deviceName: 'E2E Beta SSE' }) }).then((response) => response.json())
await fetch(`${session.baseUrl}/v1/conversations/${session.conversationId}/messages`, { method: 'POST', headers: { authorization: `Bearer ${betaLiveLogin.accessToken}`, 'content-type': 'application/json' }, body: JSON.stringify({ body: 'Live beta event while Alpha is connected.', clientNonce: 'e2e-beta-live-1' }) })
await page.waitForTimeout(1500)
messageText = await page.locator('body').innerText()
console.log('LIVE_INBOUND_SSE', messageText.includes('Live beta event while Alpha is connected.'))
const composer = page.getByTestId('composer')
const uniqueMessage = `Playwright verified SSE delivery ${Date.now()}.`
await composer.fill(uniqueMessage)
await composer.press('Enter')
await page.waitForTimeout(1500)
messageText = await page.locator('body').innerText()
console.log('DM_SENT_VISIBLE', messageText.includes(uniqueMessage))
await page.screenshot({ path: '/tmp/riftpilot-messages.png', fullPage: true })
const lastMessage = page.getByText(uniqueMessage, { exact: true }).last()
if (await lastMessage.count()) {
  await lastMessage.click({ button: 'right' })
  await page.waitForTimeout(800)
  console.log('MESSAGE_CONTEXT_MENU', (await page.getByText('Copy message link', { exact: true }).count()) > 0)
  console.log('MESSAGE_CONTEXT_DEBUG', /Copy message link/.test(await page.locator('body').innerText()))
  await page.screenshot({ path: '/tmp/riftpilot-message-menu.png', fullPage: true })
  await page.getByText('Copy message link', { exact: true }).first().click().catch(async () => { await page.keyboard.press('Escape') })
  await page.waitForTimeout(500)
  console.log('MESSAGE_CONTEXT_ACTION', (await page.getByText('Copy message link', { exact: true }).count()) === 0)
}

// Verify reconnect does not crash and reconnects cleanly.
await page.evaluate(() => window.riftpilot.realtime.reconnect())
await page.waitForTimeout(2200)
console.log('SSE_RECONNECTED', await page.evaluate(async () => (await window.riftpilot.realtime.status()).connected))

await page.locator('button[aria-label="Settings"]').click()
await page.waitForTimeout(1200)
text = await page.locator('body').innerText()
console.log('SETTINGS_PROFILE', text.includes('Public profile') || (text.includes('Profile') && text.includes('Google sign-in')))
console.log('SETTINGS_NO_RIOT_LINK', !/Riot identities|Link a Riot/i.test(text))
await page.screenshot({ path: '/tmp/riftpilot-settings.png', fullPage: true })

await page.getByRole('button', { name: /Diagnostics/ }).click()
await page.waitForTimeout(1200)
text = await page.locator('body').innerText()
console.log('DIAGNOSTICS', text.includes('Adapter health') && text.includes('Realtime SSE'))
console.log('DIAGNOSTICS_NO_KEY_PROMPT', !/RIOT_API_KEY|Riot API key|developer key/i.test(text))
await page.screenshot({ path: '/tmp/riftpilot-diagnostics.png', fullPage: true })

await page.locator('button[aria-label="Game Client"]').click()
await page.waitForTimeout(1200)
text = await page.locator('body').innerText()
console.log('CLIENT_PAGE', text.includes('Your client, clearly observed') && text.includes('Detection evidence'))
console.log('CLIENT_POLICY_BOUNDARY', text.includes('Automatic picks, bans') || text.includes('Gameplay automation'))
await page.getByRole('button', { name: /Refresh detection/i }).click()
await page.waitForTimeout(1200)
console.log('CLIENT_REFRESH', (await page.locator('body').innerText()).includes('Detection evidence'))
await page.screenshot({ path: '/tmp/riftpilot-client.png', fullPage: true })

// Real community creation through the UI, verified against the backend.
const communityName = `E2E Guild ${Date.now()}`
await page.evaluate(() => { window.location.hash = '#/communities?create=1' })
await page.getByRole('textbox', { name: 'Name' }).waitFor({ timeout: 10000 })
await page.getByRole('textbox', { name: 'Name' }).fill(communityName)
await page.getByRole('textbox', { name: 'Tag' }).fill('E2E')
await page.getByRole('textbox', { name: 'Description' }).fill('A real community created by the Playwright flow.')
await page.getByRole('button', { name: 'Create', exact: true }).click()
await page.waitForTimeout(1800)
text = await page.locator('body').innerText()
console.log('COMMUNITY_CREATED_UI', text.includes(communityName))
const verifyAuth = await fetch(`${session.baseUrl}/v1/auth/google`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: 'test:alpha@e2e.riftpilot.test:alpha@e2e.riftpilot.test:E2E Alpha', deviceName: 'E2E Verify' }) }).then((response) => response.json())
const communitiesPayload = await fetch(`${session.baseUrl}/v1/communities`, { headers: { authorization: `Bearer ${verifyAuth.accessToken}` } }).then((response) => response.json())
const communitiesAfterCreate = Array.isArray(communitiesPayload) ? communitiesPayload : (communitiesPayload.communities ?? [])
const createdCommunity = communitiesAfterCreate.find((community) => community.name === communityName)
console.log('COMMUNITY_LOOKUP', Array.isArray(communitiesPayload), communitiesAfterCreate.map((community) => community.name).slice(-3).join(','), createdCommunity?.channels?.length ?? -1)
console.log('COMMUNITY_CREATED_DB', Boolean(createdCommunity) && (createdCommunity.channels?.length ?? 0) > 0)
await page.screenshot({ path: '/tmp/riftpilot-communities-created.png', fullPage: true })

await page.locator('button[aria-label="Communities"]').click()
await page.getByText('Arcade Testers', { exact: false }).first().waitFor({ timeout: 10000 }).catch(() => {})
await page.waitForTimeout(1000)
text = await page.locator('body').innerText()
console.log('COMMUNITIES_LIVE', text.includes('Arcade Testers') && text.includes('The community channel is live.'))
const channel = page.locator('button').filter({ hasText: /^general$/ }).first()
if (await channel.count()) {
  await channel.click({ button: 'right' })
  await page.waitForTimeout(500)
  const menuVisible = await page.getByText('Rename channel', { exact: true }).count()
  console.log('CHANNEL_CONTEXT_MENU', menuVisible > 0)
  if (menuVisible) {
    await page.getByText('Rename channel', { exact: true }).first().click()
    await page.waitForTimeout(500)
    const renameInput = page.locator('div[role="dialog"] input').first()
    await renameInput.fill('general-renamed')
    await page.getByRole('button', { name: 'Save name' }).click()
    await page.waitForTimeout(1500)
    console.log('CHANNEL_RENAMED', (await page.locator('body').innerText()).includes('general-renamed'))
    const renamed = page.locator('button').filter({ hasText: /^general-renamed$/ }).first()
    if (await renamed.count()) {
      await renamed.click({ button: 'right' })
      await page.waitForTimeout(300)
      await page.getByText('Rename channel', { exact: true }).first().click()
      await page.waitForTimeout(400)
      const restoreInput = page.locator('div[role="dialog"] input').first()
      await restoreInput.fill('general')
      await page.getByRole('button', { name: 'Save name' }).click()
      await page.waitForTimeout(1200)
    }
  }
}
await page.screenshot({ path: '/tmp/riftpilot-communities.png', fullPage: true })

// Attachment upload: a 1x1 PNG sent through the real upload route and rendered in the message list.
const attachmentPath = '/tmp/riftpilot-e2e-attachment.png'
fs.writeFileSync(attachmentPath, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'))
await page.locator('button[aria-label="Direct Messages"]').click()
await page.locator('[data-participant-name="E2E Beta"]').first().waitFor({ timeout: 12000 })
await page.locator('[data-participant-name="E2E Beta"]').first().click()
await page.getByTestId('composer').waitFor({ timeout: 12000 })
const imageInput = page.locator('input[type="file"][accept*="image/png"]').first()
await imageInput.setInputFiles(attachmentPath)
await page.waitForTimeout(1600)
console.log('ATTACHMENT_PREVIEW', await page.locator('img[src*="/v1/attachments/messages/"]').count())
const attachmentText = `Attachment delivery check ${Date.now()}.`
await page.getByTestId('composer').fill(attachmentText)
await page.getByTestId('composer').press('Enter')
await page.waitForTimeout(1800)
text = await page.locator('body').innerText()
console.log('ATTACHMENT_SENT', text.includes(attachmentText))
console.log('ATTACHMENT_RENDERED', (await page.locator('img[src*="/v1/attachments/messages/"]').count()) > 0)
const renderedImage = page.getByRole('button', { name: /Open image/ }).last()
const imageSize = await renderedImage.locator('img').evaluate((image) => ({ width: image.naturalWidth, height: image.naturalHeight })).catch(() => ({ width: 0, height: 0 }))
console.log('IMAGE_PARSED', imageSize.width > 0 && imageSize.height > 0, imageSize.width + 'x' + imageSize.height)
await renderedImage.click()
await page.getByRole('dialog').waitFor({ timeout: 5000 }).catch(() => {})
console.log('IMAGE_LIGHTBOX', (await page.getByRole('dialog').count()) > 0)
await page.keyboard.press('Escape')
const attachmentSrc = await page.locator('img[src*="/v1/attachments/messages/"]').last().getAttribute('src')
console.log('ATTACHMENT_URL', attachmentSrc)
console.log('ATTACHMENT_UNIQUE_URL', Boolean(attachmentSrc) && attachmentSrc.includes('/v1/attachments/messages/') && attachmentSrc.includes('.webp'))
if (attachmentSrc) {
  const signedFetch = await fetch(attachmentSrc)
  console.log('ATTACHMENT_SIGNED_FETCH', signedFetch.status)
  const unsigned = new URL(attachmentSrc)
  unsigned.search = ''
  const unsignedFetch = await fetch(unsigned.toString())
  console.log('ATTACHMENT_UNSIGNED_BLOCKED', [400, 403].includes(unsignedFetch.status))
  const tampered = new URL(attachmentSrc)
  tampered.searchParams.set('sig', 'tampered')
  const tamperedFetch = await fetch(tampered.toString())
  console.log('ATTACHMENT_TAMPER_BLOCKED', tamperedFetch.status === 403)
}
await page.screenshot({ path: '/tmp/riftpilot-attachments.png', fullPage: true })

// Verify another user cannot read Alpha's private conversation through the live API.
const betaLogin = await fetch(`${session.baseUrl}/v1/auth/google`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: 'test:beta@e2e.riftpilot.test:beta@e2e.riftpilot.test:E2E Beta', deviceName: 'E2E Authz' }) }).then((response) => response.json())
const forbidden = await fetch(`${session.baseUrl}/v1/conversations/${session.alphaGammaConversation}/messages`, { headers: { authorization: `Bearer ${betaLogin.accessToken}` } })
console.log('AUTHZ_OUTSIDER_BLOCKED', forbidden.status === 404 || forbidden.status === 403)


await gotoTabHash('#/friends')
await page.getByText('Add Friend', { exact: true }).click()
await page.waitForTimeout(500)
await page.getByPlaceholder('pilot_handle').fill('e2e_delta')
await page.getByRole('button', { name: 'Search', exact: true }).click()
await page.getByText('@e2e_delta', { exact: true }).first().waitFor({ timeout: 15000 })
text = await page.locator('body').innerText()
console.log('FRIEND_SEARCH', text.includes('@e2e_delta'))
await page.screenshot({ path: '/tmp/riftpilot-friend-search.png', fullPage: true })

await gotoTabHash('#/settings?tab=profile')
await page.waitForTimeout(900)
const avatarFile = page.locator('input[type=file]')
await avatarFile.setInputFiles('/Users/abd/riftpilot/apps/server/scripts/fixtures/avatars/user-4.png')
await page.getByText('Avatar updated', { exact: false }).waitFor({ timeout: 12000 }).catch(() => {})
console.log('AVATAR_UPLOAD_UI', (await page.locator('body').innerText()).includes('Avatar updated') || (await page.locator('img[src*="/uploads/avatars/"]').count()) > 0)
const avatarBefore = await page.locator('img[src*="/uploads/avatars/"]').first().getAttribute('src').catch(() => null)
await page.reload()
await page.waitForTimeout(4500)
const avatarAfter = await page.locator('img[src*="/uploads/avatars/"]').first().getAttribute('src').catch(() => null)
console.log('AVATAR_PERSISTS_RELOAD', Boolean(avatarBefore) && avatarBefore === avatarAfter)
await page.screenshot({ path: '/tmp/riftpilot-profile.png', fullPage: true })


console.log('PAGE_ERRORS', logs.filter((line) => line.includes('pageerror') || line.includes('console:error')).slice(0, 20).join('\n') || 'none')
await app.close()
fs.rmSync(userDataDir, { recursive: true, force: true })
