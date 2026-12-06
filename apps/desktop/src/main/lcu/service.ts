import https from 'node:https'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { argumentValue, createPlatformAdapter, parseCommandLineArguments } from '../platform/index.ts'
import { RiotUpdateMonitor, type RiotUpdateState } from '../bridge/riot-update.ts'

export interface LcuSummoner { gameName: string; tagLine: string; puuid: string; level: number; profileIconId: number; region: string }
export interface LcuRank { tier: string; division: string; leaguePoints: number; wins: number; losses: number; queue: string }
export interface LcuMastery { championId: number; level: number; points: number; highestGrade: string }
export interface LcuMatch { gameId: number; championId: number; win: boolean; kills: number; deaths: number; assists: number; queueId: number; durationSeconds: number; playedAt: string }
export interface LcuSnapshot {
  connected: boolean
  checkedAt: string
  summoner: LcuSummoner | null
  rank: LcuRank | null
  mastery: LcuMastery[]
  ownedChampions: number
  currencies: { rp: number | null; blueEssence: number | null }
  matches: LcuMatch[]
  phase: string
  region: string | null
  update: RiotUpdateState
}

interface Credentials { port: number; token: string }

export class LcuService {
  private readonly platform = createPlatformAdapter()
  private readonly updates = new RiotUpdateMonitor()

  private async credentials(): Promise<Credentials | null> {
    for (const candidate of this.platform.lockfileCandidates()) {
      try {
        if (!this.platform.pathExists(candidate)) continue
        const raw = readFileSync(candidate, 'utf8').trim()
        const parts = raw.split(':')
        if (parts.length < 5) continue
        const port = Number(parts[2])
        const token = parts[3]
        if (Number.isInteger(port) && port > 0 && token) return { port, token }
      } catch { /* try the next local source */ }
    }
    const records = await this.platform.listProcesses()
    try {
      const raw = execFileSync('/bin/ps', ['-ww', '-axo', 'pid=,command='], { encoding: 'utf8', timeout: 4000, maxBuffer: 1024 * 1024 })
      for (const line of raw.split(/\r?\n/)) {
        if (!/LeagueClientUx/i.test(line)) continue
        const args = parseCommandLineArguments(line.replace(/^\s*\d+\s+/, ''))
        const port = Number(argumentValue(args, 'app-port'))
        const token = argumentValue(args, 'remoting-auth-token')
        if (Number.isInteger(port) && port > 0 && token) return { port, token }
      }
    } catch { /* fall through to the platform result */ }
    for (const record of records) {
      if (!/leagueclientux/i.test(`${record.name} ${record.commandLine}`)) continue
      const args = parseCommandLineArguments(record.commandLine)
      const port = Number(argumentValue(args, 'app-port'))
      const token = argumentValue(args, 'remoting-auth-token')
      if (Number.isInteger(port) && port > 0 && token) return { port, token }
    }
    return null
  }

  private request<T>(credentials: Credentials, path: string): Promise<T | null> {
    return new Promise((resolve) => {
      const request = https.request({
        hostname: '127.0.0.1', port: credentials.port, path, method: 'GET', rejectUnauthorized: false, timeout: 3500,
        headers: { authorization: `Basic ${Buffer.from(`riot:${credentials.token}`).toString('base64')}`, accept: 'application/json' },
      }, (response) => {
        const chunks: Buffer[] = []
        response.on('data', (chunk: Buffer) => chunks.push(chunk))
        response.on('end', () => {
          if (!response.statusCode || response.statusCode < 200 || response.statusCode >= 300) return resolve(null)
          try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as T) } catch { resolve(null) }
        })
      })
      request.on('timeout', () => { request.destroy(); resolve(null) })
      request.on('error', () => resolve(null))
      request.end()
    })
  }

  async snapshot(): Promise<LcuSnapshot> {
    const checkedAt = new Date().toISOString()
    const update = this.updates.read()
    const empty: LcuSnapshot = { connected: false, checkedAt, summoner: null, rank: null, mastery: [], ownedChampions: 0, currencies: { rp: null, blueEssence: null }, matches: [], phase: 'None', region: null, update }
    const credentials = await this.credentials()
    if (!credentials) return empty

    const [summonerRaw, rankedRaw, masteryRaw, ownedRaw, lootRaw, phaseRaw, regionRaw] = await Promise.all([
      this.request<Record<string, unknown>>(credentials, '/lol-summoner/v1/current-summoner'),
      this.request<Record<string, unknown>>(credentials, '/lol-ranked/v1/current-ranked-stats'),
      this.request<Array<Record<string, unknown>>>(credentials, '/lol-champion-mastery/v1/local-player/champion-mastery'),
      this.request<Array<Record<string, unknown>>>(credentials, '/lol-champions/v1/owned-champions-minimal'),
      this.request<Array<Record<string, unknown>>>(credentials, '/lol-loot/v1/player-loot'),
      this.request<string>(credentials, '/lol-gameflow/v1/gameflow-phase'),
      this.request<Record<string, unknown>>(credentials, '/riotclient/region-locale'),
    ])
    if (!summonerRaw) return empty

    const puuid = String(summonerRaw.puuid ?? '')
    const summoner: LcuSummoner = {
      gameName: String(summonerRaw.gameName ?? summonerRaw.displayName ?? 'Summoner'),
      tagLine: String(summonerRaw.tagLine ?? ''),
      puuid,
      level: Number(summonerRaw.summonerLevel ?? 0),
      profileIconId: Number(summonerRaw.profileIconId ?? 0),
      region: String(regionRaw?.region ?? ''),
    }
    const ranked = rankedRaw?.highestRankedEntry as Record<string, unknown> | undefined
    const rank = ranked ? {
      tier: String(ranked.tier ?? 'Unranked'), division: String(ranked.division ?? ''),
      leaguePoints: Number(ranked.leaguePoints ?? 0), wins: Number(ranked.wins ?? ranked.currentSeasonWinsForRewards ?? 0),
      losses: Number(ranked.losses ?? 0), queue: String(ranked.queueType ?? ''),
    } : null
    const mastery = (masteryRaw ?? []).slice(0, 6).map((entry) => ({
      championId: Number(entry.championId ?? 0), level: Number(entry.championLevel ?? 0),
      points: Number(entry.championPoints ?? 0), highestGrade: String(entry.highestGrade ?? ''),
    })).filter((entry) => entry.championId > 0)

    const currencies = { rp: null as number | null, blueEssence: null as number | null }
    for (const entry of lootRaw ?? []) {
      const name = String(entry.lootName ?? '')
      if (name === 'CURRENCY_RP') currencies.rp = Number(entry.count ?? 0)
      if (name === 'CURRENCY_IP' || name === 'CURRENCY_BLUE_ESSENCE') currencies.blueEssence = Number(entry.count ?? 0)
    }

    let matches: LcuMatch[] = []
    if (puuid) {
      const history = await this.request<Record<string, unknown>>(credentials, `/lol-match-history/v1/products/lol/${encodeURIComponent(puuid)}/matches?begIndex=0&endIndex=6`)
      const gamesWrapper = history?.games as Record<string, unknown> | undefined
      const games = Array.isArray(gamesWrapper) ? gamesWrapper as Array<Record<string, unknown>> : Array.isArray(gamesWrapper?.games) ? gamesWrapper.games as Array<Record<string, unknown>> : []
      matches = games.flatMap((game) => {
        const participants = Array.isArray(game.participants) ? (game.participants as Array<Record<string, unknown>>) : []
        const identities = Array.isArray(game.participantIdentities) ? (game.participantIdentities as Array<Record<string, unknown>>) : []
        const identity = identities.find((item) => String((item.player as Record<string, unknown> | undefined)?.puuid ?? '') === puuid)
        const participant = participants.find((item) => Number(item.participantId ?? 0) === Number(identity?.participantId ?? 0))
        const stats = participant?.stats as Record<string, unknown> | undefined
        if (!participant || !stats) return []
        return [{ gameId: Number(game.gameId ?? 0), championId: Number(participant.championId ?? 0), win: Boolean(stats.win), kills: Number(stats.kills ?? 0), deaths: Number(stats.deaths ?? 0), assists: Number(stats.assists ?? 0), queueId: Number(game.queueId ?? 0), durationSeconds: Number(game.gameDuration ?? 0), playedAt: String(game.gameCreationDate ?? '') }]
      })
    }

    return { connected: true, checkedAt, summoner, rank, mastery, ownedChampions: ownedRaw?.length ?? 0, currencies, matches, phase: typeof phaseRaw === 'string' ? phaseRaw : 'None', region: summoner.region || null, update }
  }
}
