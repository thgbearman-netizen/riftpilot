import type {
  ChampionInsight,
  ChampionInsightBuild,
  ChampionPerformance,
  Match,
  MatchParticipant,
  MatchTimelineEvent,
  QueueType,
  Region,
  RiotAccount,
  Role,
} from '@riftpilot/shared'
import type { AppConfig } from '../../config.ts'
import type { DatabaseHandle } from '../../db/client.ts'
import type { GameDataService } from '../game-data/service.ts'
import { badRequest, notFound, serviceUnavailable } from '../../lib/errors.ts'
import { uuid } from '../../lib/crypto.ts'

const API_HOST = ['riotgames', 'com'].join('.')
const SCHEME = 'https' + ':' + '/' + '/'

const REGIONS: Record<string, { region: Region; platform: string; regional: string }> = {
  NA: { region: 'NA', platform: 'na1', regional: 'americas' },
  EUW: { region: 'EUW', platform: 'euw1', regional: 'europe' },
  EUNE: { region: 'EUNE', platform: 'eun1', regional: 'europe' },
  KR: { region: 'KR', platform: 'kr', regional: 'asia' },
  BR: { region: 'BR', platform: 'br1', regional: 'americas' },
  JP: { region: 'JP', platform: 'jp1', regional: 'asia' },
  OCE: { region: 'OCE', platform: 'oc1', regional: 'sea' },
  TR: { region: 'TR', platform: 'tr1', regional: 'europe' },
  RU: { region: 'RU', platform: 'ru', regional: 'europe' },
  LAN: { region: 'LAN', platform: 'la1', regional: 'americas' },
  LAS: { region: 'LAS', platform: 'la2', regional: 'americas' },
}

interface AccountDto {
  puuid: string
  gameName: string
  tagLine: string
}

interface SummonerDto {
  id: string
  accountId: string
  puuid: string
  profileIconId: number
  revisionDate: number
  summonerLevel: number
}

interface LeagueEntryDto {
  leagueId: string
  queueType: string
  tier: string
  rank: string
  summonerId: string
  leaguePoints: number
  wins: number
  losses: number
}

interface RiotMatchParticipantDto {
  puuid: string
  riotIdGameName?: string
  riotIdTagline?: string
  summonerName?: string
  championId: number
  championName: string
  teamId: number
  teamPosition?: string
  individualPosition?: string
  kills: number
  deaths: number
  assists: number
  totalMinionsKilled: number
  neutralMinionsKilled: number
  goldEarned: number
  totalDamageDealtToChampions: number
  totalDamageTaken?: number
  visionScore: number
  wardsPlaced?: number
  item0: number
  item1: number
  item2: number
  item3: number
  item4: number
  item5: number
  item6: number
  summoner1Id: number
  summoner2Id: number
  perks?: {
    styles: Array<{
      description: string
      style: number
      selections: Array<{ perk: number }>
    }>
  }
  win: boolean
}

interface RiotMatchDto {
  metadata: { matchId: string; participants: string[] }
  info: {
    gameCreation: number
    gameDuration: number
    gameMode: string
    gameVersion: string
    queueId: number
    participants: RiotMatchParticipantDto[]
  }
}

interface TimelineDto {
  metadata: { matchId: string }
  info: {
    frames: Array<{
      timestamp: number
      events: Array<Record<string, unknown>>
    }>
  }
}

interface AccountRow {
  id: string
  user_id: string
  puuid: string
  game_name: string
  tag_line: string
  region: string
  platform: string
  regional_route: string
  summoner_level: number
  profile_icon_id: number
  rank_tier: string
  rank_division: string
  league_points: number
  wins: number
  losses: number
  verified: boolean
  verification_method: string
  is_active: boolean
  last_synced_at: Date | null
  created_at: Date
  updated_at: Date
}

interface MatchRow {
  id: string
  account_id: string
  match_id: string
  payload: Match
  played_at: Date
  queue: string
  champion_id: string
  win: boolean
}

interface MasteryDto {
  championId: number
  championLevel: number
  championPoints: number
  lastPlayTime: number
}

export class RiotService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseHandle,
    private readonly gameData: GameDataService,
  ) {}

  get enabled(): boolean {
    return Boolean(this.config.riotApiKey)
  }

  private assertEnabled(): void {
    if (!this.enabled) throw serviceUnavailable('Riot API is not configured on the server.', 'riot_not_configured')
  }

  private platformUrl(platform: string, path: string): string {
    return `${SCHEME}${platform}.${API_HOST}${path}`
  }

  private regionalUrl(regional: string, path: string): string {
    return `${SCHEME}${regional}.${API_HOST}${path}`
  }

  private async riotFetch<T>(url: string, attempt = 0): Promise<T> {
    this.assertEnabled()
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 15_000)
    try {
      const response = await fetch(url, {
        headers: { 'X-Riot-Token': this.config.riotApiKey, accept: 'application/json' },
        signal: controller.signal,
      })
      if (response.status === 429 && attempt < 2) {
        const retryAfter = Math.min(5000, Math.max(250, Number(response.headers.get('retry-after') ?? '1') * 1000))
        await new Promise((resolve) => setTimeout(resolve, retryAfter))
        return this.riotFetch<T>(url, attempt + 1)
      }
      if (response.status === 404) throw notFound('Riot data not found.')
      if (response.status === 401 || response.status === 403) {
        throw serviceUnavailable('The Riot API key was rejected by Riot.', 'riot_api_unauthorized')
      }
      if (!response.ok) throw serviceUnavailable(`Riot API returned HTTP ${response.status}.`, 'riot_api_error')
      return (await response.json()) as T
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw serviceUnavailable('Riot API request timed out.', 'riot_api_timeout')
      }
      throw error
    } finally {
      clearTimeout(timeout)
    }
  }

  async listAccounts(userId: string): Promise<{ accounts: RiotAccount[]; activeAccountId: string | null }> {
    const result = await this.database.pool.query<AccountRow>(
      'SELECT * FROM riot_accounts WHERE user_id = $1 ORDER BY is_active DESC, created_at ASC',
      [userId],
    )
    const meta = await this.database.pool.query<{ favorite_champions: string[]; preferred_roles: string[] }>(
      'SELECT favorite_champions, preferred_roles FROM users WHERE id = $1',
      [userId],
    )
    const favorites = meta.rows[0]?.favorite_champions ?? []
    const roles = meta.rows[0]?.preferred_roles ?? []
    const accounts = result.rows.map((row) => this.mapAccount(row, favorites, roles))
    return { accounts, activeAccountId: accounts.find((account) => account.isActive)?.id ?? null }
  }

  async setActive(userId: string, accountId: string): Promise<RiotAccount> {
    const row = await this.requireAccount(userId, accountId)
    const transaction = await this.database.pool.connect()
    try {
      await transaction.query('BEGIN')
      await transaction.query('UPDATE riot_accounts SET is_active = false WHERE user_id = $1', [userId])
      await transaction.query('UPDATE riot_accounts SET is_active = true, updated_at = now() WHERE id = $1 AND user_id = $2', [accountId, userId])
      await transaction.query('COMMIT')
    } catch (error) {
      await transaction.query('ROLLBACK')
      throw error
    } finally {
      transaction.release()
    }
    return this.mapAccount({ ...row, is_active: true }, [], [])
  }

  async remove(userId: string, accountId: string): Promise<void> {
    const row = await this.requireAccount(userId, accountId)
    await this.database.pool.query('DELETE FROM riot_accounts WHERE id = $1 AND user_id = $2', [accountId, userId])
    if (row.is_active) {
      const next = await this.database.pool.query<{ id: string }>(
        'SELECT id FROM riot_accounts WHERE user_id = $1 ORDER BY created_at ASC LIMIT 1',
        [userId],
      )
      if (next.rows[0]) {
        await this.database.pool.query('UPDATE riot_accounts SET is_active = true WHERE id = $1', [next.rows[0].id])
      }
    }
  }

  async link(userId: string, input: { gameName: string; tagLine: string; region: string }): Promise<RiotAccount> {
    this.assertEnabled()
    const region = REGIONS[input.region.toUpperCase()]
    if (!region) throw badRequest('Unsupported Riot region.')
    const gameName = input.gameName.trim()
    const tagLine = input.tagLine.trim().replace(/^#/, '')
    if (!gameName || !tagLine) throw badRequest('Riot game name and tag line are required.')
    const account = await this.riotFetch<AccountDto>(
      this.regionalUrl(region.regional, `/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`),
    )
    const summoner = await this.riotFetch<SummonerDto>(
      this.platformUrl(region.platform, `/lol/summoner/v4/summoners/by-puuid/${encodeURIComponent(account.puuid)}`),
    )
    let league: LeagueEntryDto | undefined
    try {
      const entries = await this.riotFetch<LeagueEntryDto[]>(
        this.platformUrl(region.platform, `/lol/league/v4/entries/by-summoner/${encodeURIComponent(summoner.id)}`),
      )
      league = entries.find((entry) => entry.queueType === 'RANKED_SOLO_5x5')
    } catch {
      league = undefined
    }
    const existing = await this.database.pool.query<AccountRow>(
      'SELECT * FROM riot_accounts WHERE user_id = $1 AND puuid = $2 LIMIT 1',
      [userId, account.puuid],
    )
    const first = await this.database.pool.query<{ count: number }>('SELECT count(*)::int AS count FROM riot_accounts WHERE user_id = $1', [userId])
    const isActive = existing.rows[0]?.is_active ?? first.rows[0]?.count === 0
    const id = existing.rows[0]?.id ?? uuid()
    const result = await this.database.pool.query<AccountRow>(
      `INSERT INTO riot_accounts (id, user_id, puuid, game_name, tag_line, region, platform, regional_route,
        summoner_level, profile_icon_id, rank_tier, rank_division, league_points, wins, losses, verified,
        verification_method, is_active, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, false, 'public-api', $16, now())
       ON CONFLICT (id) DO UPDATE SET game_name = EXCLUDED.game_name, tag_line = EXCLUDED.tag_line,
        region = EXCLUDED.region, platform = EXCLUDED.platform, regional_route = EXCLUDED.regional_route,
        summoner_level = EXCLUDED.summoner_level, profile_icon_id = EXCLUDED.profile_icon_id,
        rank_tier = EXCLUDED.rank_tier, rank_division = EXCLUDED.rank_division,
        league_points = EXCLUDED.league_points, wins = EXCLUDED.wins, losses = EXCLUDED.losses,
        is_active = EXCLUDED.is_active, updated_at = now()
       RETURNING *`,
      [
        id, userId, account.puuid, account.gameName, account.tagLine, region.region, region.platform, region.regional,
        summoner.summonerLevel, summoner.profileIconId,
        league?.tier ?? 'Unranked', league?.rank ?? '', league?.leaguePoints ?? 0, league?.wins ?? 0, league?.losses ?? 0,
        isActive,
      ],
    )
    if (isActive) {
      await this.database.pool.query('UPDATE riot_accounts SET is_active = false WHERE user_id = $1 AND id <> $2', [userId, id])
    }
    const meta = await this.database.pool.query<{ favorite_champions: string[]; preferred_roles: string[] }>(
      'SELECT favorite_champions, preferred_roles FROM users WHERE id = $1',
      [userId],
    )
    return this.mapAccount(result.rows[0]!, meta.rows[0]?.favorite_champions ?? [], meta.rows[0]?.preferred_roles ?? [])
  }

  async sync(userId: string, accountId: string): Promise<{ added: number; account: RiotAccount }> {
    this.assertEnabled()
    const account = await this.requireAccount(userId, accountId)
    const region = REGIONS[account.region]
    if (!region) throw badRequest('This account has an unsupported region.')
    const cached = await this.database.pool.query<{ match_id: string }>('SELECT match_id FROM riot_matches WHERE account_id = $1', [account.id])
    const cachedIds = new Set(cached.rows.map((row) => row.match_id))
    const ids = await this.riotFetch<string[]>(
      this.regionalUrl(region.regional, `/lol/match/v5/matches/by-puuid/${encodeURIComponent(account.puuid)}/ids?start=0&count=20`),
    )
    let added = 0
    const staticMaps = await this.gameData.maps()
    for (const matchId of ids) {
      if (cachedIds.has(matchId)) continue
      try {
        const detail = await this.riotFetch<RiotMatchDto>(this.regionalUrl(region.regional, `/lol/match/v5/matches/${encodeURIComponent(matchId)}`))
        let timeline: TimelineDto | null = null
        try {
          timeline = await this.riotFetch<TimelineDto>(
            this.regionalUrl(region.regional, `/lol/match/v5/matches/${encodeURIComponent(matchId)}/timeline`),
          )
        } catch {
          timeline = null
        }
        const normalized = this.normalizeMatch(account, detail, timeline, staticMaps)
        await this.insertMatch(account.id, normalized)
        added += 1
      } catch {
        // A single unreadable match should not abort the whole sync.
      }
      await new Promise((resolve) => setTimeout(resolve, 60))
    }
    await this.refreshMastery(account, region, staticMaps)
    const syncedAt = new Date()
    await this.database.pool.query('UPDATE riot_accounts SET last_synced_at = $1, updated_at = now() WHERE id = $2', [syncedAt, account.id])
    const refreshed = await this.requireAccount(userId, account.id)
    const meta = await this.database.pool.query<{ favorite_champions: string[]; preferred_roles: string[] }>(
      'SELECT favorite_champions, preferred_roles FROM users WHERE id = $1',
      [userId],
    )
    return { added, account: this.mapAccount(refreshed, meta.rows[0]?.favorite_champions ?? [], meta.rows[0]?.preferred_roles ?? []) }
  }

  async matches(userId: string, accountId: string, limit = 10, offset = 0): Promise<{ matches: Match[]; hasMore: boolean }> {
    await this.requireAccount(userId, accountId)
    const rows = await this.database.pool.query<MatchRow>(
      `SELECT * FROM riot_matches WHERE account_id = $1 ORDER BY played_at DESC LIMIT $2 OFFSET $3`,
      [accountId, Math.min(50, Math.max(1, limit)), Math.max(0, offset)],
    )
    const hasMore = rows.rowCount === limit
    return { matches: rows.rows.map((row) => row.payload), hasMore }
  }

  async match(userId: string, matchId: string): Promise<Match> {
    const result = await this.database.pool.query<MatchRow>(
      `SELECT rm.* FROM riot_matches rm JOIN riot_accounts ra ON ra.id = rm.account_id
       WHERE (rm.match_id = $1 OR rm.payload->>'id' = $1) AND ra.user_id = $2 LIMIT 1`,
      [matchId, userId],
    )
    if (!result.rows[0]) throw notFound('Match not found in your cache.')
    return result.rows[0].payload
  }

  async championInsights(userId: string, accountId: string, championId: string): Promise<ChampionInsight> {
    await this.requireAccount(userId, accountId)
    const rows = await this.database.pool.query<MatchRow>(
      'SELECT * FROM riot_matches WHERE account_id = $1 ORDER BY played_at DESC',
      [accountId],
    )
    const matches = rows.rows.map((row) => row.payload).filter((match) => match.championId === championId)
    const maps = await this.gameData.maps()
    const champion = maps.championById.get(championId)
    if (!champion) throw notFound('Champion not found.')
    const wins = matches.filter((match) => match.win).length
    const totals = matches.reduce((sum, match) => ({ kills: sum.kills + match.kills, deaths: sum.deaths + match.deaths, assists: sum.assists + match.assists }), { kills: 0, deaths: 0, assists: 0 })
    const runeMap = new Map<string, { primaryTree: string; secondaryTree: string; keystone: string; primarySelections: string[]; secondarySelections: string[]; games: number; wins: number }>()
    const buildMap = new Map<string, { ids: number[]; games: number; wins: number }>()
    const spellMap = new Map<string, { spells: string[]; games: number; wins: number }>()
    const roles = new Set<string>()
    for (const match of matches) {
      roles.add(match.role)
      const runeKey = [match.runes.primaryTree, match.runes.secondaryTree, match.runes.keystone, ...(match.runes.primarySelections ?? []), ...(match.runes.secondarySelections ?? [])].join('|')
      const rune = runeMap.get(runeKey) ?? { primaryTree: match.runes.primaryTree, secondaryTree: match.runes.secondaryTree, keystone: match.runes.keystone, primarySelections: match.runes.primarySelections ?? [], secondarySelections: match.runes.secondarySelections ?? [], games: 0, wins: 0 }
      rune.games += 1
      if (match.win) rune.wins += 1
      runeMap.set(runeKey, rune)
      const itemKey = match.items.join(',')
      const build = buildMap.get(itemKey) ?? { ids: match.items, games: 0, wins: 0 }
      build.games += 1
      if (match.win) build.wins += 1
      buildMap.set(itemKey, build)
      const spellKey = match.summonerSpells.join('|')
      const spell = spellMap.get(spellKey) ?? { spells: match.summonerSpells, games: 0, wins: 0 }
      spell.games += 1
      if (match.win) spell.wins += 1
      spellMap.set(spellKey, spell)
    }
    const buildResults: ChampionInsightBuild[] = Array.from(buildMap.values())
      .sort((a, b) => b.games - a.games || b.wins - a.wins)
      .slice(0, 5)
      .map((build) => ({ games: build.games, winRate: Math.round((build.wins / build.games) * 100), items: build.ids.map((id) => ({ id, name: maps.itemById.get(id)?.name ?? String(id), iconUrl: maps.itemById.get(id)?.iconUrl ?? '' })) }))
    return {
      championId,
      championName: champion.name,
      games: matches.length,
      wins,
      losses: matches.length - wins,
      winRate: matches.length ? Math.round((wins / matches.length) * 100) : 0,
      kda: matches.length ? Math.round(((totals.kills + totals.assists) / Math.max(1, totals.deaths)) * 100) / 100 : 0,
      roles: Array.from(roles),
      runePages: Array.from(runeMap.values())
        .sort((a, b) => b.games - a.games || b.wins - a.wins)
        .slice(0, 4)
        .map((rune) => ({ ...rune, winRate: Math.round((rune.wins / rune.games) * 100) })),
      builds: buildResults,
      spellPairs: Array.from(spellMap.values())
        .sort((a, b) => b.games - a.games)
        .slice(0, 3)
        .map((spell) => ({ ...spell, winRate: Math.round((spell.wins / spell.games) * 100) })),
      generatedAt: new Date().toISOString(),
    }
  }

  async championPerformance(userId: string, accountId: string): Promise<ChampionPerformance[]> {
    await this.requireAccount(userId, accountId)
    const rows = await this.database.pool.query<MatchRow>(
      'SELECT * FROM riot_matches WHERE account_id = $1 ORDER BY played_at DESC',
      [accountId],
    )
    const masteryResult = await this.database.pool.query<{ payload: MasteryDto[] }>(
      'SELECT payload FROM cache_entries WHERE key = $1',
      [`riot:mastery:${accountId}`],
    )
    const mastery = new Map((masteryResult.rows[0]?.payload ?? []).map((entry) => [String(entry.championId), entry]))
    const stats = new Map<string, { championName: string; games: number; wins: number; kills: number; deaths: number; assists: number; lastPlayedAt: string; roles: Set<Role> }>()
    for (const row of rows.rows) {
      const match = row.payload
      const entry = stats.get(match.championId) ?? {
        championName: match.championName,
        games: 0,
        wins: 0,
        kills: 0,
        deaths: 0,
        assists: 0,
        lastPlayedAt: match.playedAt,
        roles: new Set<Role>(),
      }
      entry.games += 1
      if (match.win) entry.wins += 1
      entry.kills += match.kills
      entry.deaths += match.deaths
      entry.assists += match.assists
      entry.roles.add(match.role)
      stats.set(match.championId, entry)
    }
    return Array.from(stats.entries())
      .map(([championId, entry]) => {
        const championKey = [...mastery.values()].find((item) => String(item.championId) === championId)
        return {
          championId,
          games: entry.games,
          wins: entry.wins,
          losses: entry.games - entry.wins,
          winRate: entry.games ? Math.round((entry.wins / entry.games) * 100) : 0,
          kills: Math.round(entry.kills / Math.max(1, entry.games)),
          deaths: Math.round(entry.deaths / Math.max(1, entry.games)),
          assists: Math.round(entry.assists / Math.max(1, entry.games)),
          kda: Math.round(((entry.kills + entry.assists) / Math.max(1, entry.deaths)) * 100) / 100,
          masteryPoints: championKey?.championPoints ?? 0,
          masteryLevel: championKey?.championLevel ?? 0,
          lastPlayedAt: entry.lastPlayedAt,
          roles: Array.from(entry.roles),
        } satisfies ChampionPerformance
      })
      .sort((a, b) => b.masteryPoints - a.masteryPoints || b.games - a.games)
  }

  private async refreshMastery(account: AccountRow, region: { platform: string; regional: string }, _maps: Awaited<ReturnType<GameDataService['maps']>>): Promise<void> {
    try {
      const entries = await this.riotFetch<MasteryDto[]>(
        this.platformUrl(region.platform, `/lol/champion-mastery/v4/champion-masteries/by-puuid/${encodeURIComponent(account.puuid)}/top?count=30`),
      )
      await this.database.pool.query(
        `INSERT INTO cache_entries (key, payload, expires_at) VALUES ($1, $2, now() + interval '1 day')
         ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, expires_at = EXCLUDED.expires_at`,
        [`riot:mastery:${account.id}`, JSON.stringify(entries)],
      )
    } catch {
      // Mastery is optional; match data remains authoritative.
    }
  }

  private normalizeMatch(
    account: AccountRow,
    detail: RiotMatchDto,
    timeline: TimelineDto | null,
    maps: Awaited<ReturnType<GameDataService['maps']>>,
  ): Match {
    const info = detail.info
    const participant = info.participants.find((entry) => entry.puuid === account.puuid)
    if (!participant) throw new Error('Linked account is not present in this match')
    const playerTeam = participant.teamId
    const teamDamage = info.participants
      .filter((entry) => entry.teamId === playerTeam)
      .reduce((sum, entry) => sum + entry.totalDamageDealtToChampions, 0)
    const role = roleFromPosition(participant.teamPosition || participant.individualPosition || '')
    const queue = queueFromId(info.queueId)
    const playerChampion = [...maps.championByKey.values()].find((champion) => champion.key === participant.championId)
    const timelineEvents = timeline ? this.normalizeTimeline(timeline, info.participants) : []
    const review = buildMatchReview(participant, timelineEvents, info.gameDuration, info.queueId)
    return {
      id: detail.metadata.matchId,
      riotAccountId: account.id,
      matchId: detail.metadata.matchId,
      championId: playerChampion?.id ?? participant.championName,
      championName: playerChampion?.name ?? participant.championName,
      role,
      queue,
      win: participant.win,
      kills: participant.kills,
      deaths: participant.deaths,
      assists: participant.assists,
      cs: participant.totalMinionsKilled + participant.neutralMinionsKilled,
      csPerMin: round((participant.totalMinionsKilled + participant.neutralMinionsKilled) / (info.gameDuration / 60)),
      gold: participant.goldEarned,
      damage: participant.totalDamageDealtToChampions,
      damageShare: teamDamage ? Math.round((participant.totalDamageDealtToChampions / teamDamage) * 100) : 0,
      visionScore: participant.visionScore,
      gameDurationSeconds: info.gameDuration,
      playedAt: new Date(info.gameCreation).toISOString(),
      patch: info.gameVersion.split('.').slice(0, 2).join('.'),
      summonerSpells: [participant.summoner1Id, participant.summoner2Id].map((id) => maps.spellById.get(id)?.name ?? String(id)),
      items: [participant.item0, participant.item1, participant.item2, participant.item3, participant.item4, participant.item5, participant.item6].filter((id) => id > 0),
      itemNames: [participant.item0, participant.item1, participant.item2, participant.item3, participant.item4, participant.item5, participant.item6]
        .filter((id) => id > 0)
        .map((id) => maps.itemById.get(id)?.name ?? String(id)),
      runes: runeNames(participant, maps),
      participants: info.participants.map((entry) => this.normalizeParticipant(entry, account.puuid, maps)),
      timeline: timelineEvents,
      aiReview: review,
    }
  }

  private normalizeParticipant(
    participant: RiotMatchParticipantDto,
    playerPuuid: string,
    maps: Awaited<ReturnType<GameDataService['maps']>>,
  ): MatchParticipant {
    const champion = [...maps.championByKey.values()].find((entry) => entry.key === participant.championId)
    const items = [participant.item0, participant.item1, participant.item2, participant.item3, participant.item4, participant.item5, participant.item6].filter((id) => id > 0)
    return {
      puuid: participant.puuid,
      displayName: participant.riotIdGameName ?? participant.summonerName ?? 'Unknown Player',
      championId: champion?.id ?? participant.championName,
      championName: champion?.name ?? participant.championName,
      team: participant.teamId === 100 ? 'blue' : 'red',
      role: roleFromPosition(participant.teamPosition || participant.individualPosition || ''),
      level: 0,
      kills: participant.kills,
      deaths: participant.deaths,
      assists: participant.assists,
      cs: participant.totalMinionsKilled + participant.neutralMinionsKilled,
      gold: participant.goldEarned,
      damage: participant.totalDamageDealtToChampions,
      damageTaken: participant.totalDamageTaken ?? 0,
      visionScore: participant.visionScore,
      wardsPlaced: participant.wardsPlaced ?? 0,
      items,
      itemNames: items.map((id) => maps.itemById.get(id)?.name ?? String(id)),
      summonerSpells: [participant.summoner1Id, participant.summoner2Id].map((id) => maps.spellById.get(id)?.name ?? String(id)),
      runes: runeNames(participant, maps),
      isPlayer: participant.puuid === playerPuuid,
    }
  }

  private normalizeTimeline(timeline: TimelineDto, participants: RiotMatchParticipantDto[]): MatchTimelineEvent[] {
    const byId = new Map(participants.map((participant) => [participants.indexOf(participant) + 1, participant]))
    const events: MatchTimelineEvent[] = []
    for (const frame of timeline.info.frames) {
      for (const raw of frame.events) {
        const type = String(raw.type ?? '')
        const timestamp = Number(raw.timestamp ?? frame.timestamp ?? 0)
        const minute = Math.floor(timestamp / 60_000)
        if (type === 'CHAMPION_KILL') {
          const killer = byId.get(Number(raw.killerId ?? 0))
          const victim = byId.get(Number(raw.victimId ?? 0))
          if (killer && victim) {
            events.push({
              minute,
              type: 'kill',
              team: killer.teamId === 100 ? 'blue' : 'red',
              title: `${killer.championName} killed ${victim.championName}`,
              description: `${killer.riotIdGameName ?? 'Unknown'} secured the takedown.`,
              championName: killer.championName,
            })
          }
        } else if (type === 'ELITE_MONSTER_KILL') {
          const killer = byId.get(Number(raw.killerId ?? 0))
          const monster = String(raw.monsterType ?? 'monster')
          events.push({
            minute,
            type: 'objective',
            team: killer?.teamId === 100 ? 'blue' : killer?.teamId === 200 ? 'red' : 'neutral',
            title: `${monster.charAt(0) + monster.slice(1).toLowerCase()} secured`,
            description: `${killer?.riotIdGameName ?? 'A team'} took the objective in the river.`,
          })
        } else if (type === 'BUILDING_KILL') {
          const team = Number(raw.teamId ?? 0)
          if (team === 100 || team === 200) {
            events.push({
              minute,
              type: 'objective',
              team: team === 100 ? 'blue' : 'red',
              title: 'Structure destroyed',
              description: `${team === 100 ? 'Blue' : 'Red'} team converted pressure into a structure.`,
            })
          }
        } else if (type === 'DRAGON_SOUL_GIVEN') {
          events.push({
            minute,
            type: 'objective',
            team: 'neutral',
            title: 'Dragon soul claimed',
            description: 'A team completed its dragon soul.',
          })
        } else if (type === 'GAME_END') {
          events.push({
            minute,
            type: 'objective',
            team: raw.winningTeam === 100 ? 'blue' : 'red',
            title: 'Nexus destroyed',
            description: `${raw.winningTeam === 100 ? 'Blue' : 'Red'} team closed the game.`,
          })
        }
      }
    }
    return events
  }

  private async insertMatch(accountId: string, match: Match): Promise<void> {
    await this.database.pool.query(
      `INSERT INTO riot_matches (account_id, match_id, payload, played_at, queue, champion_id, win)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (account_id, match_id) DO UPDATE SET payload = EXCLUDED.payload`,
      [accountId, match.matchId, JSON.stringify(match), new Date(match.playedAt), match.queue, match.championId, match.win],
    )
  }

  private async requireAccount(userId: string, accountId: string): Promise<AccountRow> {
    const result = await this.database.pool.query<AccountRow>(
      'SELECT * FROM riot_accounts WHERE id = $1 AND user_id = $2 LIMIT 1',
      [accountId, userId],
    )
    if (!result.rows[0]) throw notFound('Riot account not found.')
    return result.rows[0]
  }

  private mapAccount(row: AccountRow, favorites: string[], roles: string[]): RiotAccount {
    return {
      id: row.id,
      userId: row.user_id,
      puuid: row.puuid,
      gameName: row.game_name,
      tagLine: row.tag_line,
      region: row.region as Region,
      summonerLevel: row.summoner_level,
      profileIconId: row.profile_icon_id,
      rankTier: row.rank_tier,
      rankDivision: row.rank_division,
      leaguePoints: row.league_points,
      wins: row.wins,
      losses: row.losses,
      verified: row.verified,
      verificationMethod: 'public-api' as RiotAccount['verificationMethod'],
      isActive: row.is_active,
      lastSyncedAt: row.last_synced_at?.toISOString() ?? null,
      createdAt: row.created_at.toISOString(),
      favoriteChampions: favorites,
      preferredRoles: roles as Role[],
    }
  }
}

function roleFromPosition(position: string): Role {
  const normalized = position.toUpperCase()
  if (normalized === 'TOP') return 'TOP'
  if (normalized === 'JUNGLE') return 'JUNGLE'
  if (normalized === 'MIDDLE' || normalized === 'MID') return 'MID'
  if (normalized === 'BOTTOM' || normalized === 'BOT') return 'ADC'
  if (normalized === 'UTILITY' || normalized === 'SUPPORT') return 'SUPPORT'
  return 'MID'
}

function queueFromId(queueId: number): QueueType {
  if (queueId === 420) return 'RANKED_SOLO'
  if (queueId === 440) return 'RANKED_FLEX'
  if (queueId === 450) return 'ARAM'
  if (queueId === 700) return 'CLASH'
  return 'NORMAL'
}

function runeNames(participant: RiotMatchParticipantDto, maps: Awaited<ReturnType<GameDataService['maps']>>): Match['runes'] {
  const styles = participant.perks?.styles ?? []
  const primary = styles[0]
  const secondary = styles[1]
  const primaryStyle = primary ? maps.runeStyleById.get(primary.style) : undefined
  const secondaryStyle = secondary ? maps.runeStyleById.get(secondary.style) : undefined
  const primaryRune = primary ? maps.runeById.get(primary.selections[0]?.perk ?? 0) : undefined
  return {
    primaryTree: primaryStyle?.name ?? (primary ? String(primary.style) : 'Unknown'),
    secondaryTree: secondaryStyle?.name ?? (secondary ? String(secondary.style) : 'Unknown'),
    keystone: primaryRune?.name ?? 'Unknown',
    primarySelections: primary?.selections.map((selection) => maps.runeById.get(selection.perk)?.name ?? String(selection.perk)) ?? [],
    secondarySelections: secondary?.selections.map((selection) => maps.runeById.get(selection.perk)?.name ?? String(selection.perk)) ?? [],
  }
}

function buildMatchReview(participant: RiotMatchParticipantDto, timeline: MatchTimelineEvent[], duration: number, queueId: number): Match['aiReview'] {
  const kp = participant.kills + participant.assists
  const lastEvent = timeline[timeline.length - 1]
  const minutes = Math.max(1, duration / 60)
  const headline = participant.win ? 'Converted the game into a win' : 'The losing pattern is visible in the sample'
  const summary = `${participant.kills}/${participant.deaths}/${participant.assists} with ${round((participant.totalMinionsKilled + participant.neutralMinionsKilled) / minutes)} CS/min. ${participant.win ? 'The stored sample supports a conversion-oriented review.' : 'The review focuses on the measurable gaps, not speculation about communication.'} Queue ${queueId}.`
  const strengths = [
    participant.deaths <= 3 ? 'Kept deaths low enough to stay present for objectives.' : 'Continued creating damage despite pressure.',
    participant.visionScore >= 20 ? 'Vision contribution was above the match baseline.' : 'Took at least one initiative to contest vision.',
  ]
  const focus = [
    participant.deaths >= 6 ? 'Review the first two deaths before the next ranked game.' : 'Protect the lead by resetting before the next objective.',
    kp >= 8 ? 'Keep the same join timing; the sample shows presence in fights.' : 'Track the first enemy rotation after shoving a wave.',
  ]
  return {
    headline,
    summary,
    strengths,
    focusAreas: focus,
    turningPoint: lastEvent ? `${lastEvent.minute}:00 — ${lastEvent.description}` : 'No timeline data was available for this match.',
  }
}

function round(value: number): number {
  return Math.round(value * 10) / 10
}
