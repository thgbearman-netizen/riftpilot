import { sql } from 'drizzle-orm'
import {
  bigint,
  bigserial,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    googleSub: text('google_sub').notNull(),
    email: text('email'),
    emailVerified: boolean('email_verified').notNull().default(false),
    displayName: text('display_name').notNull(),
    handle: text('handle').notNull(),
    avatarUrl: text('avatar_url'),
    bannerUrl: text('banner_url'),
    bio: text('bio').notNull().default(''),
    status: text('status').notNull().default('online'),
    accountStatus: text('account_status').notNull().default('active'),
    customStatus: text('custom_status').notNull().default(''),
    preferredRoles: jsonb('preferred_roles').$type<string[]>().notNull().default([]),
    favoriteChampions: jsonb('favorite_champions').$type<string[]>().notNull().default([]),
    privacy: jsonb('privacy').$type<Record<string, boolean>>().notNull().default({}),
    preferences: jsonb('preferences').$type<Record<string, unknown>>().notNull().default({}),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('users_google_sub_uq').on(table.googleSub),
    uniqueIndex('users_email_uq').on(table.email),
    uniqueIndex('users_handle_uq').on(table.handle),
    index('users_display_name_idx').on(table.displayName),
  ],
)

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    familyId: uuid('family_id').notNull(),
    refreshTokenHash: text('refresh_token_hash').notNull(),
    deviceName: text('device_name').notNull().default('RiftPilot Desktop'),
    userAgent: text('user_agent').notNull().default(''),
    ipHash: text('ip_hash').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokedReason: text('revoked_reason'),
    replacedBy: uuid('replaced_by'),
  },
  (table) => [
    uniqueIndex('sessions_refresh_hash_uq').on(table.refreshTokenHash),
    index('sessions_user_idx').on(table.userId),
    index('sessions_family_idx').on(table.familyId),
    index('sessions_expiry_idx').on(table.expiresAt),
  ],
)

export const userBlocks = pgTable(
  'user_blocks',
  {
    blockerId: uuid('blocker_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    blockedId: uuid('blocked_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.blockerId, table.blockedId] }),
    index('user_blocks_blocked_idx').on(table.blockedId),
  ],
)

export const friendships = pgTable(
  'friendships',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    requesterId: uuid('requester_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    addresseeId: uuid('addressee_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('friendships_pair_uq').on(table.requesterId, table.addresseeId),
    index('friendships_addressee_idx').on(table.addresseeId, table.status),
    index('friendships_requester_idx').on(table.requesterId, table.status),
  ],
)

export const communities = pgTable(
  'communities',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerId: uuid('owner_id').references(() => users.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    tag: text('tag').notNull(),
    description: text('description').notNull().default(''),
    iconUrl: text('icon_url'),
    accent: text('accent').notNull().default('#ff5a5f'),
    visibility: text('visibility').notNull().default('public'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('communities_slug_uq').on(table.slug),
    index('communities_owner_idx').on(table.ownerId),
  ],
)

export const communityMembers = pgTable(
  'community_members',
  {
    communityId: uuid('community_id')
      .notNull()
      .references(() => communities.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('member'),
    permissions: bigint('permissions', { mode: 'bigint' }).notNull().default(0n),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.communityId, table.userId] }),
    index('community_members_user_idx').on(table.userId),
  ],
)

export const roles = pgTable('roles', {
  id: uuid('id').defaultRandom().primaryKey(),
  communityId: uuid('community_id').notNull().references(() => communities.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  permissions: bigint('permissions', { mode: 'bigint' }).notNull().default(0n),
  position: integer('position').notNull().default(0),
})

export const memberRoles = pgTable('member_roles', {
  communityId: uuid('community_id').notNull(),
  userId: uuid('user_id').notNull(),
  roleId: uuid('role_id').notNull().references(() => roles.id, { onDelete: 'cascade' }),
}, (table) => [primaryKey({ columns: [table.communityId, table.userId, table.roleId] })])

export const channelOverwrites = pgTable('channel_overwrites', {
  channelId: uuid('channel_id').notNull().references(() => channels.id, { onDelete: 'cascade' }),
  targetType: text('target_type').notNull(),
  targetId: uuid('target_id').notNull(),
  allow: bigint('allow', { mode: 'bigint' }).notNull().default(0n),
  deny: bigint('deny', { mode: 'bigint' }).notNull().default(0n),
}, (table) => [primaryKey({ columns: [table.channelId, table.targetType, table.targetId] })])

export const channels = pgTable(
  'channels',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    snowflake: bigint('snowflake', { mode: 'bigint' }),
    communityId: uuid('community_id')
      .notNull()
      .references(() => communities.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    topic: text('topic').notNull().default(''),
    kind: text('kind').notNull().default('text'),
    position: integer('position').notNull().default(0),
    private: boolean('private').notNull().default(false),
    badge: text('badge').notNull().default(''),
    badgeColor: text('badge_color').notNull().default('violet'),
    iconUrl: text('icon_url'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('channels_community_name_uq').on(table.communityId, table.name)],
)

export const conversations = pgTable(
  'conversations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    kind: text('kind').notNull(),
    dmKey: text('dm_key'),
    communityId: uuid('community_id').references(() => communities.id, { onDelete: 'cascade' }),
    channelId: uuid('channel_id').references(() => channels.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('conversations_dm_key_uq').on(table.dmKey),
    uniqueIndex('conversations_channel_uq').on(table.channelId),
    index('conversations_community_idx').on(table.communityId),
  ],
)

export const conversationMembers = pgTable(
  'conversation_members',
  {
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    lastReadAt: timestamp('last_read_at', { withTimezone: true }),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.conversationId, table.userId] }),
    index('conversation_members_user_idx').on(table.userId),
  ],
)

export const messages = pgTable(
  'messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    snowflake: bigint('snowflake', { mode: 'bigint' }),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    senderId: uuid('sender_id').references(() => users.id, { onDelete: 'set null' }),
    senderName: text('sender_name'),
    body: text('body').notNull(),
    kind: text('kind').notNull().default('text'),
    clientNonce: text('client_nonce'),
    attachments: jsonb('attachments').$type<Array<Record<string, unknown>>>().notNull().default([]),
    replyToId: uuid('reply_to_id'),
    pinnedAt: timestamp('pinned_at', { withTimezone: true }),
    pinnedBy: uuid('pinned_by'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    stickerId: text('sticker_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    editedAt: timestamp('edited_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    index('messages_conversation_created_idx').on(table.conversationId, table.createdAt),
    uniqueIndex('messages_client_nonce_uq').on(table.conversationId, table.senderId, table.clientNonce),
  ],
)

export const presenceConnections = pgTable(
  'presence_connections',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    connectedAt: timestamp('connected_at', { withTimezone: true }).notNull().defaultNow(),
    lastHeartbeatAt: timestamp('last_heartbeat_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    userAgent: text('user_agent').notNull().default(''),
  },
  (table) => [
    index('presence_user_idx').on(table.userId),
    index('presence_expiry_idx').on(table.expiresAt),
  ],
)

export const streamEvents = pgTable(
  'stream_events',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    audienceUserId: uuid('audience_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('stream_events_audience_idx').on(table.audienceUserId, table.id)],
)

export const riotAccounts = pgTable(
  'riot_accounts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    puuid: text('puuid').notNull(),
    gameName: text('game_name').notNull(),
    tagLine: text('tag_line').notNull(),
    region: text('region').notNull(),
    platform: text('platform').notNull(),
    regionalRoute: text('regional_route').notNull(),
    summonerLevel: integer('summoner_level').notNull().default(0),
    profileIconId: integer('profile_icon_id').notNull().default(0),
    rankTier: text('rank_tier').notNull().default('Unranked'),
    rankDivision: text('rank_division').notNull().default(''),
    leaguePoints: integer('league_points').notNull().default(0),
    wins: integer('wins').notNull().default(0),
    losses: integer('losses').notNull().default(0),
    verified: boolean('verified').notNull().default(false),
    verificationMethod: text('verification_method').notNull().default('public-api'),
    isActive: boolean('is_active').notNull().default(false),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('riot_accounts_user_puuid_uq').on(table.userId, table.puuid),
    index('riot_accounts_user_idx').on(table.userId),
  ],
)

export const riotMatches = pgTable(
  'riot_matches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => riotAccounts.id, { onDelete: 'cascade' }),
    matchId: text('match_id').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    playedAt: timestamp('played_at', { withTimezone: true }).notNull(),
    queue: text('queue').notNull(),
    championId: text('champion_id').notNull(),
    win: boolean('win').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('riot_matches_account_match_uq').on(table.accountId, table.matchId),
    index('riot_matches_account_date_idx').on(table.accountId, table.playedAt),
  ],
)

export const cacheEntries = pgTable(
  'cache_entries',
  {
    key: text('key').primaryKey(),
    payload: jsonb('payload').$type<unknown>().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('cache_entries_expiry_idx').on(table.expiresAt)],
)


export const registrationInvites = pgTable(
  'registration_invites',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: text('email').notNull(),
    codeHash: text('code_hash').notNull(),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('registration_invites_code_uq').on(table.codeHash), index('registration_invites_email_idx').on(table.email)],
)

export const pendingRegistrations = pgTable('pending_registrations', {
  id: uuid('id').defaultRandom().primaryKey(),
  googleSub: text('google_sub').notNull(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull(),
  avatarUrl: text('avatar_url'),
  emailVerified: boolean('email_verified').notNull().default(false),
  codeHash: text('code_hash').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  attempts: integer('attempts').notNull().default(0),
  sends: integer('sends').notNull().default(1),
  lastSentAt: timestamp('last_sent_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex('pending_registrations_google_sub_uq').on(table.googleSub), uniqueIndex('pending_registrations_email_uq').on(sql`lower(${table.email})`)])

export const pendingRegistrationHandoffs = pgTable('pending_registration_handoffs', {
  id: uuid('id').defaultRandom().primaryKey(),
  pendingId: uuid('pending_id').notNull().references(() => pendingRegistrations.id, { onDelete: 'cascade' }),
  codeHash: text('code_hash').notNull(),
  ipHash: text('ip_hash').notNull().default(''),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  consumedAt: timestamp('consumed_at', { withTimezone: true }),
}, (table) => [uniqueIndex('pending_registration_handoffs_hash_uq').on(table.codeHash)])

export const oauthTransactions = pgTable(
  'oauth_transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    desktopState: text('desktop_state').notNull(),
    browserState: text('browser_state').notNull(),
    returnUri: text('return_uri').notNull(),
    codeVerifier: text('code_verifier').notNull(),
    registrationInviteHash: text('registration_invite_hash'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('oauth_transactions_browser_state_uq').on(table.browserState),
    index('oauth_transactions_expiry_idx').on(table.expiresAt),
  ],
)

export const desktopAuthCodes = pgTable(
  'desktop_auth_codes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    codeHash: text('code_hash').notNull(),
    ipHash: text('ip_hash').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('desktop_auth_codes_hash_uq').on(table.codeHash),
    index('desktop_auth_codes_expiry_idx').on(table.expiresAt),
  ],
)


export const runePresets = pgTable(
  'rune_presets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    championId: text('champion_id').notNull(),
    role: text('role').notNull(),
    name: text('name').notNull(),
    primaryTree: text('primary_tree').notNull(),
    secondaryTree: text('secondary_tree').notNull(),
    primarySelections: jsonb('primary_selections').$type<string[]>().notNull().default([]),
    secondarySelections: jsonb('secondary_selections').$type<string[]>().notNull().default([]),
    shards: jsonb('shards').$type<string[]>().notNull().default([]),
    summonerSpells: jsonb('summoner_spells').$type<string[]>().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('rune_presets_user_idx').on(table.userId),
    uniqueIndex('rune_presets_user_name_uq').on(table.userId, table.name),
  ],
)
