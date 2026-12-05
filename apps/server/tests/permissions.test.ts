import { describe, expect, it } from 'vitest'
import { basePermissions, can, Permissions, resolvePermissions } from '../src/lib/permissions.ts'

describe('permission bitfields', () => {
  it('grants owner/admin all permissions and denies anonymous access', () => {
    expect(can(basePermissions('owner'), 'ADMINISTRATOR')).toBe(true)
    expect(can(basePermissions('admin'), 'BAN_MEMBERS')).toBe(true)
    expect(can(basePermissions(null), 'VIEW_CHANNEL')).toBe(false)
  })

  it('applies member and moderator defaults', () => {
    expect(can(basePermissions('member'), 'SEND_MESSAGES')).toBe(true)
    expect(can(basePermissions('member'), 'MANAGE_CHANNELS')).toBe(false)
    expect(can(basePermissions('moderator'), 'MANAGE_MESSAGES')).toBe(true)
    expect(can(basePermissions('moderator'), 'BAN_MEMBERS')).toBe(false)
  })

  it('applies overwrites in everyone, role, member order', () => {
    const role = resolvePermissions({ role: 'member', everyoneOverwrite: { allow: 0n, deny: Permissions.SEND_MESSAGES }, roleOverwrites: [{ allow: Permissions.SEND_MESSAGES, deny: 0n }] })
    expect(can(role, 'SEND_MESSAGES')).toBe(true)
    const member = resolvePermissions({ role: 'member', roleOverwrites: [{ allow: 0n, deny: Permissions.SEND_MESSAGES }], memberOverwrite: { allow: Permissions.SEND_MESSAGES, deny: 0n } })
    expect(can(member, 'SEND_MESSAGES')).toBe(true)
  })
})
