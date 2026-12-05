import fs from 'node:fs'
import path from 'node:path'
const session = JSON.parse(fs.readFileSync('/tmp/riftpilot-e2e-session.json', 'utf8'))
const base = session.baseUrl
const results = []
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`) }
async function login(idToken) { return fetch(`${base}/v1/auth/google`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken, deviceName: 'Business audit' }) }).then(async (r) => ({ status: r.status, body: await r.json() })) }
async function openStream(token) { const controller = new AbortController(); const response = await fetch(`${base}/v1/events`, { headers: { authorization: `Bearer ${token}` }, signal: controller.signal }); if (!response.ok || !response.body) throw new Error(`stream ${response.status}`); const reader = response.body.getReader(); void (async () => { try { while (true) { const { done } = await reader.read(); if (done) break } } catch {} })(); return controller }
async function api(token, pathname, options = {}) { const r = await fetch(`${base}${pathname}`, { method: options.method ?? 'GET', headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: options.body !== undefined ? JSON.stringify(options.body) : undefined }); const text = await r.text(); let body = null; try { body = text ? JSON.parse(text) : null } catch { body = text } return { status: r.status, body } }
const alpha = await login('test:alpha@e2e.riftpilot.test:alpha@e2e.riftpilot.test:E2E Alpha')
const beta = await login('test:beta@e2e.riftpilot.test:beta@e2e.riftpilot.test:E2E Beta')
const gamma = await login('test:gamma@e2e.riftpilot.test:gamma@e2e.riftpilot.test:E2E Gamma')
const sqlProbe = await api(alpha.body.accessToken, '/v1/users/search?q=%27%20OR%201%3D1--')
check('friend_search_parameterized', sqlProbe.status === 200 && Array.isArray(sqlProbe.body) && sqlProbe.body.length < 10, String(sqlProbe.status))
const malformedConversation = await api(alpha.body.accessToken, '/v1/conversations/not-a-uuid/messages')
check('malformed_identifier_returns_client_error', malformedConversation.status === 400, String(malformedConversation.status))
const xssBody = `<img src=x onerror=alert(1)> audit-${Date.now()}`
const xssMessage = await api(beta.body.accessToken, `/v1/conversations/${session.conversationId}/messages`, { method: 'POST', body: { body: xssBody, clientNonce: `xss-${Date.now()}` } })
const xssRead = await api(alpha.body.accessToken, `/v1/conversations/${session.conversationId}/messages`)
const xssStored = (xssRead.body.messages ?? []).find((message) => message.id === xssMessage.body.id)
check('message_body_stays_literal', xssStored?.body === xssBody, xssStored ? 'literal' : 'missing')
const alphaStream = await openStream(alpha.body.accessToken)
const outsider = await login(`test:outsider-${Date.now()}@e2e.riftpilot.test:outsider-${Date.now()}@e2e.riftpilot.test:E2E Outsider`)
const secondOutsider = await login(`test:second-${Date.now()}@e2e.riftpilot.test:second-${Date.now()}@e2e.riftpilot.test:E2E Second`)

const communities = await api(alpha.body.accessToken, '/v1/communities')
const list = Array.isArray(communities.body) ? communities.body : communities.body.communities
const arcade = list.find((community) => community.name === 'Arcade Testers')
const general = arcade.channels.find((channel) => channel.name === 'general')
const generalConversation = await api(alpha.body.accessToken, `/v1/conversations/by-channel/${general.id}`)
const generalId = generalConversation.body.id

const outsiderRead = await api(outsider.body.accessToken, `/v1/conversations/${generalId}/messages`)
check('outsider_cannot_read_public_channel', outsiderRead.status === 403 || outsiderRead.status === 404, String(outsiderRead.status))
const outsiderWrite = await api(outsider.body.accessToken, `/v1/conversations/${generalId}/messages`, { method: 'POST', body: { body: 'outside', clientNonce: `out-${Date.now()}` } })
check('outsider_cannot_write_public_channel', outsiderWrite.status === 403 || outsiderWrite.status === 404, String(outsiderWrite.status))

const privateChannel = await api(alpha.body.accessToken, `/v1/communities/${arcade.id}/channels`, { method: 'POST', body: { name: `private-audit-${Date.now() % 10000}`, kind: 'text', private: true } })
await api(alpha.body.accessToken, `/v1/communities/${arcade.id}/channels/${privateChannel.body.id}/members`, { method: 'POST', body: { userId: beta.body.user.id } })
const privateConversation = await api(alpha.body.accessToken, `/v1/conversations/by-channel/${privateChannel.body.id}`)
const betaPrivate = await api(beta.body.accessToken, `/v1/conversations/${privateConversation.body.id}/messages`)
const gammaPrivate = await api(gamma.body.accessToken, `/v1/conversations/${privateConversation.body.id}/messages`)
check('invited_member_can_read_private_channel', betaPrivate.status === 200, String(betaPrivate.status))
check('community_member_cannot_read_private_channel', gammaPrivate.status === 403 || gammaPrivate.status === 404, String(gammaPrivate.status))

const betaCreateChannel = await api(beta.body.accessToken, `/v1/communities/${arcade.id}/channels`, { method: 'POST', body: { name: 'beta-forbidden', kind: 'text' } })
check('member_cannot_create_channel', betaCreateChannel.status === 403, String(betaCreateChannel.status))
const betaAddMember = await api(beta.body.accessToken, `/v1/communities/${arcade.id}/channels/${privateChannel.body.id}/members`, { method: 'POST', body: { userId: gamma.body.user.id } })
check('member_cannot_manage_private_members', betaAddMember.status === 403, String(betaAddMember.status))
const betaBan = await api(beta.body.accessToken, `/v1/communities/${arcade.id}/bans`, { method: 'POST', body: { userId: gamma.body.user.id, reason: 'audit' } })
check('member_cannot_ban', betaBan.status === 403, String(betaBan.status))

const invite = await api(alpha.body.accessToken, `/v1/communities/${arcade.id}/channels/${general.id}/invites`, { method: 'POST', body: { maxUses: 1, expiresInHours: 1 } })
const firstAccept = await api(outsider.body.accessToken, `/v1/invites/${invite.body.token}/accept`, { method: 'POST' })
const secondAccept = await api(secondOutsider.body.accessToken, `/v1/invites/${invite.body.token}/accept`, { method: 'POST' })
check('one_use_invite_accepts_first_user', firstAccept.status < 300, String(firstAccept.status))
check('one_use_invite_rejects_second_user', secondAccept.status >= 400, String(secondAccept.status))

const betaMessage = await api(beta.body.accessToken, `/v1/conversations/${session.conversationId}/messages`, { method: 'POST', body: { body: `unread audit ${Date.now()}`, clientNonce: `unread-${Date.now()}` } })
const unreadBefore = await api(alpha.body.accessToken, '/v1/conversations/unread-count')
const conversationsBefore = await api(alpha.body.accessToken, '/v1/conversations?kind=direct')
await api(alpha.body.accessToken, `/v1/conversations/${session.conversationId}/read`, { method: 'POST' })
const unreadAfter = await api(alpha.body.accessToken, '/v1/conversations/unread-count')
const conversationsAfter = await api(alpha.body.accessToken, '/v1/conversations?kind=direct')
const targetBefore = (conversationsBefore.body ?? []).find((conversation) => conversation.id === session.conversationId)
const targetAfter = (conversationsAfter.body ?? []).find((conversation) => conversation.id === session.conversationId)
check('unread_count_increases_for_recipient', betaMessage.status < 300 && unreadBefore.body.count >= 1 && targetBefore?.unread >= 1, `${unreadBefore.body?.count}`)
check('mark_read_clears_target_conversation_unread', targetAfter?.unread === 0, `target ${targetBefore?.unread} -> ${targetAfter?.unread}; global ${unreadAfter.body?.count}`)

const avatarBase64 = fs.readFileSync('/Users/abd/riftpilot/apps/server/scripts/fixtures/avatars/user-1.png').toString('base64')
const avatarUpload = await api(alpha.body.accessToken, '/v1/me/avatar', { method: 'PUT', body: { data: avatarBase64, contentType: 'image/png' } })
const betaProfile = await api(beta.body.accessToken, `/v1/users/${alpha.body.user.id}`)
check('profile_visible_to_other_users', avatarUpload.status === 200 && betaProfile.status === 200 && Boolean(betaProfile.body?.avatarUrl), `${avatarUpload.status}/${betaProfile.status}`)
const hideProfile = await api(alpha.body.accessToken, '/v1/me', { method: 'PATCH', body: { privacy: { publicProfile: false } } })
const hiddenProfile = await api(beta.body.accessToken, `/v1/users/${alpha.body.user.id}`)
check('profile_privacy_hides_optional_fields', hideProfile.status === 200 && hiddenProfile.status === 200 && hiddenProfile.body?.private === true && !hiddenProfile.body?.avatarUrl && !hiddenProfile.body?.displayName && !hiddenProfile.body?.handle, `${hiddenProfile.status} ${JSON.stringify(hiddenProfile.body)?.slice(0,160)}`)
const hiddenSearch = await api(beta.body.accessToken, '/v1/users/search?q=E2E%20Alpha')
check('private_profile_absent_from_search', hiddenSearch.status === 200 && !(hiddenSearch.body ?? []).some((user) => user.id === alpha.body.user.id), `${hiddenSearch.status}`)
await api(alpha.body.accessToken, '/v1/me', { method: 'PATCH', body: { privacy: { publicProfile: true } } })
const hidePresence = await api(alpha.body.accessToken, '/v1/me', { method: 'PATCH', body: { privacy: { showPresence: false } } })
const betaFriendsHiddenPresence = await api(beta.body.accessToken, '/v1/friends')
const alphaOffline = (Array.isArray(betaFriendsHiddenPresence.body) ? betaFriendsHiddenPresence.body : betaFriendsHiddenPresence.body?.friends ?? []).find((friend) => friend.id === alpha.body.user.id)
const hiddenPresenceProfile = await api(beta.body.accessToken, `/v1/users/${alpha.body.user.id}`)
check('presence_privacy_hides_online_state', hidePresence.status === 200 && alphaOffline?.status === 'offline' && hiddenPresenceProfile.body?.status === 'offline', `${alphaOffline?.status}/${hiddenPresenceProfile.body?.status}`)
await api(alpha.body.accessToken, '/v1/me', { method: 'PATCH', body: { privacy: { showPresence: true } } })
await api(alpha.body.accessToken, '/v1/me', { method: 'PATCH', body: { privacy: { publicProfile: true } } })

const betaSessions = await api(beta.body.accessToken, '/v1/auth/sessions')
const betaSessionId = (Array.isArray(betaSessions.body) ? betaSessions.body[0]?.id : betaSessions.body?.sessions?.[0]?.id)
const crossRevoke = betaSessionId ? await api(alpha.body.accessToken, `/v1/auth/sessions/${betaSessionId}`, { method: 'DELETE' }) : { status: 0 }
const betaSessionsAfter = await api(beta.body.accessToken, '/v1/auth/sessions')
check('session_revoke_cross_user_blocked', crossRevoke.status === 404 && (Array.isArray(betaSessionsAfter.body) ? betaSessionsAfter.body : betaSessionsAfter.body?.sessions ?? []).some((item) => item.id === betaSessionId), String(crossRevoke.status))
const alphaMessage = await api(alpha.body.accessToken, `/v1/conversations/${session.conversationId}/messages`, { method: 'POST', body: { body: 'permission target', clientNonce: `permission-${Date.now()}` } })
const crossDelete = await api(beta.body.accessToken, `/v1/messages/${alphaMessage.body.id}`, { method: 'DELETE' })
check('message_delete_cross_user_blocked', crossDelete.status === 403, String(crossDelete.status))
const presenceUpdate = await api(alpha.body.accessToken, '/v1/me', { method: 'PATCH', body: { status: 'dnd', customStatus: 'Presence audit' } })
const betaFriends = await api(beta.body.accessToken, '/v1/friends')
const friendList = Array.isArray(betaFriends.body) ? betaFriends.body : (betaFriends.body?.friends ?? [])
const alphaAsSeenByBeta = friendList.find((friend) => friend.id === alpha.body.user.id)
check('presence_status_visible_to_friends', presenceUpdate.status === 200 && alphaAsSeenByBeta?.status === 'dnd', `${alphaAsSeenByBeta?.status}`)
check('custom_status_visible_to_friends', alphaAsSeenByBeta?.activity === 'Presence audit', `${alphaAsSeenByBeta?.activity}`)
const hiddenActivity = await api(alpha.body.accessToken, '/v1/me', { method: 'PATCH', body: { preferences: { showRiotActivity: false } } })
const betaFriendsHidden = await api(beta.body.accessToken, '/v1/friends')
const alphaHidden = (Array.isArray(betaFriendsHidden.body) ? betaFriendsHidden.body : betaFriendsHidden.body?.friends ?? []).find((friend) => friend.id === alpha.body.user.id)
const hiddenProfileAfter = await api(beta.body.accessToken, `/v1/users/${alpha.body.user.id}`)
check('activity_visibility_setting_hides_activity', hiddenActivity.status === 200 && alphaHidden?.activity === '' && hiddenProfileAfter.body?.customStatus === '', `${alphaHidden?.activity}/${hiddenProfileAfter.body?.customStatus}`)
await api(alpha.body.accessToken, '/v1/me', { method: 'PATCH', body: { preferences: { showRiotActivity: true }, status: 'online', customStatus: 'Looking for a duo' } })
await api(alpha.body.accessToken, '/v1/me', { method: 'PATCH', body: { status: 'online', customStatus: 'Looking for a duo' } })

const massAssign = await api(alpha.body.accessToken, '/v1/me', { method: 'PATCH', body: { displayName: 'E2E Alpha', role: 'owner', isAdmin: true, preferences: { theme: 'rift-dark' } } })
check('profile_ignores_unknown_privilege_fields', massAssign.status === 200 && !('role' in massAssign.body) && !('isAdmin' in massAssign.body), String(massAssign.status))
const selfEscalate = await api(beta.body.accessToken, `/v1/communities/${arcade.id}/members/${beta.body.user.id}`, { method: 'PATCH', body: { role: 'owner' } })
check('member_role_patch_not_exposed', selfEscalate.status === 404 || selfEscalate.status === 405 || selfEscalate.status === 403, String(selfEscalate.status))

alphaStream.abort()
const failed = results.filter((ok) => !ok).length
console.log(`SUMMARY ${results.length - failed}/${results.length} passed`)
if (failed) process.exit(1)
