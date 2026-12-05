export const Permissions = {
  VIEW_CHANNEL: 1n << 0n,
  SEND_MESSAGES: 1n << 1n,
  MANAGE_MESSAGES: 1n << 2n,
  ATTACH_FILES: 1n << 3n,
  CONNECT: 1n << 4n,
  SPEAK: 1n << 5n,
  MUTE_MEMBERS: 1n << 6n,
  MANAGE_CHANNELS: 1n << 7n,
  KICK_MEMBERS: 1n << 8n,
  BAN_MEMBERS: 1n << 9n,
  ADMINISTRATOR: 1n << 10n,
} as const

export type PermissionName = keyof typeof Permissions
export type PermissionRole = 'owner' | 'admin' | 'moderator' | 'member' | null

const ALL = Object.values(Permissions).reduce((value, bit) => value | bit, 0n)
const MEMBER = Permissions.VIEW_CHANNEL | Permissions.SEND_MESSAGES | Permissions.ATTACH_FILES | Permissions.CONNECT | Permissions.SPEAK
const MODERATOR = MEMBER | Permissions.MANAGE_MESSAGES | Permissions.MUTE_MEMBERS

export function basePermissions(role: PermissionRole): bigint {
  if (role === 'owner' || role === 'admin') return ALL
  if (role === 'moderator') return MODERATOR
  if (role === 'member') return MEMBER
  return 0n
}

export function resolvePermissions(input: {
  role: PermissionRole
  rolePermissions?: bigint
  everyoneOverwrite?: { allow: bigint; deny: bigint }
  roleOverwrites?: Array<{ allow: bigint; deny: bigint }>
  memberOverwrite?: { allow: bigint; deny: bigint }
}): bigint {
  if (input.role === 'owner' || input.role === 'admin') return ALL
  let permissions = basePermissions(input.role) | (input.rolePermissions ?? 0n)
  if (input.everyoneOverwrite) permissions = (permissions & ~input.everyoneOverwrite.deny) | input.everyoneOverwrite.allow
  for (const overwrite of input.roleOverwrites ?? []) permissions = (permissions & ~overwrite.deny) | overwrite.allow
  if (input.memberOverwrite) permissions = (permissions & ~input.memberOverwrite.deny) | input.memberOverwrite.allow
  return permissions
}

export function can(permissions: bigint, permission: PermissionName): boolean {
  return (permissions & Permissions[permission]) === Permissions[permission]
}
