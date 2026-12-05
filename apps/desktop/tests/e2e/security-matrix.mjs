import fs from 'node:fs'
const session = JSON.parse(fs.readFileSync('/tmp/riftpilot-e2e-session.json', 'utf8'))
const base = session.baseUrl
const results = []
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`) }
async function login(who) {
  const ids = {
    alpha: 'test:alpha@e2e.riftpilot.test:alpha@e2e.riftpilot.test:E2E Alpha',
    beta: 'test:beta@e2e.riftpilot.test:beta@e2e.riftpilot.test:E2E Beta',
    gamma: 'test:gamma@e2e.riftpilot.test:gamma@e2e.riftpilot.test:E2E Gamma',
    delta: 'test:delta@e2e.riftpilot.test:delta@e2e.riftpilot.test:E2E Delta',
  }
  const r = await fetch(`${base}/v1/auth/google`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: ids[who], deviceName: `Matrix ${who}` }) })
  if (!r.ok) throw new Error(`login ${who} ${r.status}`)
  return r.json()
}
async function loginRaw(idToken) {
  const r = await fetch(`${base}/v1/auth/google`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken, deviceName: 'Matrix extra' }) })
  if (!r.ok) throw new Error(`login extra ${r.status}`)
  return r.json()
}
async function api(token, path, options = {}) {
  const r = await fetch(`${base}${path}`, { ...options, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(options.body ? { 'content-type': 'application/json' } : {}), ...(options.headers ?? {}) }, body: options.body ? JSON.stringify(options.body) : undefined })
  const text = await r.text(); let body = null
  try { body = text ? JSON.parse(text) : null } catch { body = text }
  return { status: r.status, body, headers: r.headers }
}
const alpha = await login('alpha'), beta = await login('beta'), gamma = await login('gamma'), delta = await login('delta')
const directPayload = await api(alpha.accessToken, '/v1/conversations?kind=direct')
const directList = Array.isArray(directPayload.body) ? directPayload.body : (directPayload.body.conversations ?? [])
const alphaBetaConversation = directList.find((conversation) => conversation.participantName === 'E2E Beta')?.id ?? alphaBetaConversation
const alphaGammaConversation = directList.find((conversation) => conversation.participantName === 'E2E Gamma')?.id ?? alphaGammaConversation
const created = await api(alpha.accessToken, '/v1/communities', { method: 'POST', body: { name: `Matrix Private ${Date.now()}`, tag: 'MTP', description: 'Authorization matrix community.', visibility: 'private' } })
const community = created.body
check('community_created_real', created.status === 201 && (community.channels?.length ?? 0) > 0)
check('community_outsider_read_blocked', [403, 404].includes((await api(beta.accessToken, `/v1/communities/${community.id}`)).status))
check('community_outsider_rename_blocked', [403, 404].includes((await api(beta.accessToken, `/v1/communities/${community.id}/channels/${community.channels[0].id}`, { method: 'PATCH', body: { name: 'owned' } })).status))
const voiceChannel = await api(alpha.accessToken, `/v1/communities/${community.id}/channels`, { method: 'POST', body: { name: 'secure-voice', kind: 'voice' } })
check('voice_channel_created', voiceChannel.status === 201, String(voiceChannel.status))
if (voiceChannel.body?.id) {
  check('voice_outsider_join_blocked', [403, 404].includes((await api(beta.accessToken, `/v1/communities/${community.id}/channels/${voiceChannel.body.id}/voice/join`, { method: 'POST' })).status))
  check('voice_outsider_list_blocked', [403, 404].includes((await api(beta.accessToken, `/v1/communities/${community.id}/channels/${voiceChannel.body.id}/voice`)).status))
  await api(alpha.accessToken, `/v1/communities/${community.id}/channels/${voiceChannel.body.id}/voice/join`, { method: 'POST' })
  check('voice_signal_to_non_participant_blocked', [403, 404].includes((await api(alpha.accessToken, '/v1/voice/signal', { method: 'POST', body: { communityId: community.id, channelId: voiceChannel.body.id, toUserId: beta.user.id, signalType: 'offer', data: { sdp: 'x' } } })).status))
  await api(alpha.accessToken, `/v1/communities/${community.id}/channels/${voiceChannel.body.id}/voice/leave`, { method: 'POST' })
}
check('dm_outsider_read_blocked', [403, 404].includes((await api(beta.accessToken, `/v1/conversations/${alphaGammaConversation}/messages`)).status))
check('dm_outsider_write_blocked', [403, 404].includes((await api(beta.accessToken, `/v1/conversations/${alphaGammaConversation}/messages`, { method: 'POST', body: { body: 'IDOR write' } })).status))
const ownMessage = await api(alpha.accessToken, `/v1/conversations/${alphaBetaConversation}/messages`, { method: 'POST', body: { body: `matrix ownership ${Date.now()}` } })
check('message_created', ownMessage.status === 201, String(ownMessage.status))
if (ownMessage.body?.id) {
  check('message_foreign_edit_blocked', [403, 404].includes((await api(beta.accessToken, `/v1/messages/${ownMessage.body.id}`, { method: 'PATCH', body: { body: 'hijacked' } })).status))
  check('message_foreign_delete_blocked', [403, 404].includes((await api(beta.accessToken, `/v1/messages/${ownMessage.body.id}`, { method: 'DELETE' })).status))
}
const epsilonStamp = Date.now()
const epsilon = await loginRaw(`test:epsilon-${epsilonStamp}@e2e.riftpilot.test:epsilon-${epsilonStamp}@e2e.riftpilot.test:E2E Epsilon ${epsilonStamp}`)
const request = await api(alpha.accessToken, '/v1/friends/requests', { method: 'POST', body: { userId: epsilon.user.id } })
const requestId = request.body?.request?.id ?? request.body?.id
check('friend_request_created', [200, 201].includes(request.status) && Boolean(requestId), String(request.status))
if (requestId) {
  check('friend_request_wrong_user_blocked', [403, 404].includes((await api(beta.accessToken, `/v1/friends/requests/${requestId}/accept`, { method: 'POST' })).status))
  check('friend_request_addressee_allowed', (await api(epsilon.accessToken, `/v1/friends/requests/${requestId}/accept`, { method: 'POST' })).status === 200)
}
const rotate = await login('alpha')
const rotateResult = await api('', '/v1/auth/refresh', { method: 'POST', body: { refreshToken: rotate.refreshToken, deviceName: 'Matrix rotate' } })
check('refresh_rotates', rotateResult.status === 200 && rotateResult.body?.refreshToken && rotateResult.body.refreshToken !== rotate.refreshToken)
check('refresh_reuse_blocked', [401, 403].includes((await api('', '/v1/auth/refresh', { method: 'POST', body: { refreshToken: rotate.refreshToken, deviceName: 'Matrix reuse' } })).status))
check('refresh_family_revoked', [401, 403].includes((await api('', '/v1/auth/refresh', { method: 'POST', body: { refreshToken: rotateResult.body?.refreshToken, deviceName: 'Matrix after reuse' } })).status))
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const upload = await api(alpha.accessToken, '/v1/uploads/message', { method: 'POST', body: { data: `data:image/png;base64,${png}`, contentType: 'image/png' } })
check('attachment_uploaded', upload.status === 201 && upload.body?.url?.includes('sig='), String(upload.status))
if (upload.body?.url) {
  check('attachment_signed_fetch', (await fetch(upload.body.url)).status === 200)
  const unsigned = new URL(upload.body.url); unsigned.search = ''
  check('attachment_unsigned_blocked', [400, 403].includes((await fetch(unsigned.toString())).status))
  const tampered = new URL(upload.body.url); tampered.searchParams.set('sig', 'tampered')
  check('attachment_tamper_blocked', [400, 403].includes((await fetch(tampered.toString())).status))
  const attachment = { id: 'matrix-image', url: upload.body.url, name: upload.body.name, contentType: 'image/webp', kind: 'image', width: 1, height: 1 }
  const validMessage = await api(alpha.accessToken, `/v1/conversations/${alphaBetaConversation}/messages`, { method: 'POST', body: { body: '', attachments: [attachment] } })
  check('attachment_message_accepts_signed_upload', validMessage.status === 201, String(validMessage.status))
  const badType = await api(alpha.accessToken, `/v1/conversations/${alphaBetaConversation}/messages`, { method: 'POST', body: { body: '', attachments: [{ ...attachment, contentType: 'image/png' }] } })
  check('attachment_message_rejects_untrusted_type', badType.status === 400, String(badType.status))
  const badSig = new URL(upload.body.url); badSig.searchParams.set('sig', 'forged')
  const badUrl = await api(alpha.accessToken, `/v1/conversations/${alphaBetaConversation}/messages`, { method: 'POST', body: { body: '', attachments: [{ ...attachment, url: badSig.toString() }] } })
  check('attachment_message_rejects_forged_url', badUrl.status === 400, String(badUrl.status))
  const svg = Buffer.from('<svg><script>alert(1)</script></svg>').toString('base64')
  check('attachment_svg_disguise_rejected', (await api(alpha.accessToken, '/v1/uploads/message', { method: 'POST', body: { data: svg, contentType: 'image/png' } })).status === 400)
  const pngFixture = fs.readFileSync('/Users/abd/riftpilot/apps/server/scripts/fixtures/avatars/user-1.png')
  const polyglot = Buffer.concat([pngFixture, Buffer.from('<script>alert(1)</script>')]).toString('base64')
  const polyUpload = await api(alpha.accessToken, '/v1/uploads/message', { method: 'POST', body: { data: polyglot, contentType: 'image/png' } })
  check('attachment_polyglot_reencoded', polyUpload.status === 201, String(polyUpload.status))
  if (polyUpload.body?.url) {
    const polyFetch = await fetch(polyUpload.body.url)
    const polyBytes = Buffer.from(await polyFetch.arrayBuffer()).toString('latin1')
    check('attachment_polyglot_script_stripped', polyFetch.headers.get('content-type')?.includes('image/webp') && !polyBytes.includes('<script>'))
  }
}
async function sseProbe(token, durationMs = 2200) {
  const controller = new AbortController()
  const response = await fetch(`${base}/v1/events`, { headers: { authorization: `Bearer ${token}`, accept: 'text/event-stream' }, signal: controller.signal })
  const reader = response.body.getReader(); const decoder = new TextDecoder(); let text = ''
  const timer = setTimeout(() => controller.abort(), durationMs)
  try { while (true) { const { done, value } = await reader.read(); if (done) break; text += decoder.decode(value, { stream: true }) } } catch {}
  clearTimeout(timer); return text
}
const marker = `sse audience ${Date.now()}`
const alphaSse = sseProbe(alpha.accessToken, 2600)
await new Promise((r) => setTimeout(r, 300))
await api(beta.accessToken, `/v1/conversations/${alphaBetaConversation}/messages`, { method: 'POST', body: { body: marker } })
check('sse_audience_positive', (await alphaSse).includes(marker))
const deltaSse = sseProbe(delta.accessToken, 2000)
await new Promise((r) => setTimeout(r, 300))
await api(beta.accessToken, `/v1/conversations/${alphaBetaConversation}/messages`, { method: 'POST', body: { body: marker + ' delta' } })
check('sse_audience_negative', !(await deltaSse).includes(marker + ' delta'))
const health = await fetch(`${base}/health`)
check('helmet_nosniff', health.headers.get('x-content-type-options') === 'nosniff', health.headers.get('x-content-type-options') ?? 'missing')
const cors = await fetch(`${base}/v1/config`, { headers: { origin: 'http://127.0.0.1:9999' } })
check('cors_disallows_unknown_origin', !cors.headers.get('access-control-allow-origin'), cors.headers.get('access-control-allow-origin') ?? 'none')
const failed = results.filter((result) => !result.ok)
console.log(`SUMMARY ${results.length - failed.length}/${results.length} passed`)
if (failed.length) { console.error('FAILED', failed.map((result) => result.name).join(', ')); process.exit(1) }
