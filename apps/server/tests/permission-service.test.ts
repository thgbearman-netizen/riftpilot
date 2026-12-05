import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { TestContext } from './helpers.ts'
import { api, closeTestContext, createTestContext, login, resetDatabase } from './helpers.ts'
import { PermissionService } from '../src/lib/permission-service.ts'
import { Permissions } from '../src/lib/permissions.ts'

let context: TestContext
beforeAll(async () => { context = await createTestContext() })
afterAll(async () => closeTestContext(context))
beforeEach(async () => resetDatabase(context))

async function setup() {
  const owner = await login(context, { sub: 'perm-owner', email: 'perm-owner@example.com', name: 'Owner' })
  const member = await login(context, { sub: 'perm-member', email: 'perm-member@example.com', name: 'Member' })
  const community = await api(context, 'POST', '/v1/communities', owner.accessToken, { name: 'Permission Lab', tag: 'PLAB', description: 'matrix' })
  await api(context, 'POST', `/v1/communities/${community.json().id}/join`, member.accessToken)
  const channel = await api(context, 'POST', `/v1/communities/${community.json().id}/channels`, owner.accessToken, { name: 'permission-room', kind: 'text', private: true })
  const invite = await api(context, 'POST', `/v1/communities/${community.json().id}/channels/${channel.json().id}/invites`, owner.accessToken, { maxUses: 10, expiresInHours: 1 })
  const accepted = await api(context, 'POST', `/v1/invites/${invite.json().token}/accept`, member.accessToken)
  expect(accepted.statusCode).toBe(200)
  const permissions = new PermissionService(context.database)
  return { owner, member, community: community.json(), channel: channel.json(), permissions }
}

describe('permission service', () => {
  it('grants owner and invited member channel access, denies outsider', async () => {
    const { owner, member, community, channel, permissions } = await setup()
    expect(await permissions.canViewChannel(owner.user.id, channel.id)).toBe(true)
    expect(await permissions.canViewChannel(member.user.id, channel.id)).toBe(true)
    expect(await permissions.canSendMessage(member.user.id, channel.id)).toBe(true)
    const outsider = await login(context, { sub: 'perm-out', email: 'perm-out@example.com', name: 'Outsider' })
    expect(await permissions.canViewChannel(outsider.user.id, channel.id)).toBe(false)
    expect(await api(context, 'GET', `/v1/communities/${community.id}/channels/${channel.id}/settings`, member.accessToken).then((r) => r.statusCode)).not.toBe(200)
  })

  it('applies role and member overwrites in order', async () => {
    const { owner, member, community, channel, permissions } = await setup()
    const role = await context.database.pool.query<{ id: string }>("INSERT INTO roles (community_id, name, permissions, position) VALUES ($1, 'No send', 0, 3) RETURNING id", [community.id])
    await context.database.pool.query('INSERT INTO member_roles (community_id, user_id, role_id) VALUES ($1, $2, $3)', [community.id, member.user.id, role.rows[0]!.id])
    await context.database.pool.query("INSERT INTO channel_overwrites (channel_id, target_type, target_id, allow, deny) VALUES ($1, 'role', $2, 0, $3)", [channel.id, role.rows[0]!.id, Permissions.SEND_MESSAGES])
    expect(await permissions.canSendMessage(member.user.id, channel.id)).toBe(false)
    await context.database.pool.query("INSERT INTO channel_overwrites (channel_id, target_type, target_id, allow, deny) VALUES ($1, 'member', $2, $3, 0)", [channel.id, member.user.id, Permissions.SEND_MESSAGES])
    expect(await permissions.canSendMessage(member.user.id, channel.id)).toBe(true)
    expect(await permissions.canSendMessage(owner.user.id, channel.id)).toBe(true)
  })
})
