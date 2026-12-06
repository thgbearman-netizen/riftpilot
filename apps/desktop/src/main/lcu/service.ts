import https from 'node:https'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { argumentValue, createPlatformAdapter, parseCommandLineArguments } from '../platform/index.ts'
import { RiotUpdateMonitor, type RiotUpdateState } from '../bridge/riot-update.ts'

export interface LcuSummoner { gameName: string; tagLine: string; puuid: string; level: number; profileIconId: number; region: string }
export interface LcuRank { tier: string; division: string; leaguePoints: number; wins: number; losses: number; queue: string }
export interface LcuMastery { championId: number; level: number; points: number; highestGrade: string }
export interface LcuMatch { gameId: number; championId: number; win: boolean; kills: number; deaths: number; assists: number; queueId: number; durationSeconds: number; playedAt: string }
export interface LcuGameProcess { running: boolean; pid: number | null; path: string | null; gameId: number | null; detectedAt: string | null }
export interface LcuChampSelectAction { id: number; actorCellId: number; championId: number; completed: boolean; isInProgress: boolean; type: string; pickTurn: number }
export interface LcuRunePage {
  id: number
  name: string
  current: boolean
  isActive: boolean
  isTemporary: boolean
  isValid: boolean
  primaryStyleId: number
  subStyleId: number
  selectedPerkIds: number[]
  recommendationChampionId: number | null
  runeRecommendationId: string | null
}

export interface LcuRuneOverride {
  primaryStyleId: number
  subStyleId: number
  selectedPerkIds: number[]
}

export interface LcuRuneApplyOutcome {
  ok: boolean
  status: number
  message: string
  page: LcuRunePage | null
}

export interface LcuChampionSummary {
  id: number
  name: string
  roles: string[]
}

interface RunePreset {
  primaryStyleId: number
  subStyleId: number
  selectedPerkIds: number[]
  label: string
}

const RUNE_PRESETS: Record<string, RunePreset> = {
  MID: { primaryStyleId: 8200, subStyleId: 8300, selectedPerkIds: [8229, 8226, 8210, 8237, 8304, 8347, 5008, 5008, 5011], label: 'Sorcery / Inspiration' },
  TOP: { primaryStyleId: 8000, subStyleId: 8400, selectedPerkIds: [8005, 9111, 9104, 8014, 8444, 8451, 5008, 5008, 5011], label: 'Precision / Resolve' },
  JUNGLE: { primaryStyleId: 8000, subStyleId: 8100, selectedPerkIds: [8005, 9111, 9104, 8014, 8139, 8106, 5008, 5008, 5011], label: 'Precision / Domination' },
  ADC: { primaryStyleId: 8000, subStyleId: 8200, selectedPerkIds: [8005, 8009, 9104, 8014, 8233, 8236, 5005, 5008, 5011], label: 'Precision / Sorcery' },
  SUPPORT: { primaryStyleId: 8200, subStyleId: 8300, selectedPerkIds: [8214, 8226, 8210, 8237, 8304, 8347, 5008, 5008, 5011], label: 'Sorcery / Inspiration' },
}

function normalizeRuneRole(role: string | undefined, roles: string[]): string {
  const value = (role ?? '').toLowerCase()
  if (value === 'top') return 'TOP'
  if (value === 'middle' || value === 'mid') return 'MID'
  if (value === 'bottom' || value === 'adc') return 'ADC'
  if (value === 'utility' || value === 'support') return 'SUPPORT'
  if (value === 'jungle') return 'JUNGLE'
  if (roles.includes('support')) return 'SUPPORT'
  if (roles.includes('marksman')) return 'ADC'
  if (roles.includes('mage')) return 'MID'
  if (roles.includes('tank') || roles.includes('fighter')) return 'TOP'
  if (roles.includes('assassin')) return 'MID'
  return 'MID'
}

export interface LcuLiveChampSelect {
  active: boolean
  localPlayerCellId: number
  phase: string
  timeLeft: number
  totalTime: number
  actions: LcuChampSelectAction[]
  myTeam: Array<{ cellId: number; summonerId: number; championId: number; assignedPosition: string }>
  theirTeam: Array<{ cellId: number; summonerId: number; championId: number; assignedPosition: string }>
  bans: number[]
  pickableChampionIds: number[]
}
export interface LcuSnapshot {
  connected: boolean
  checkedAt: string
  summoner: LcuSummoner | null
  rank: LcuRank | null
  mastery: LcuMastery[]
  ownedChampions: number
  ownedChampionIds: number[]
  currencies: { rp: number | null; blueEssence: number | null }
  matches: LcuMatch[]
  phase: string
  region: string | null
  friends: Array<{ name: string; tag: string; availability: string; gameStatus: string; championId: number }>
  lobby: { queueId: number; isCustom: boolean; members: number; invitations: number } | null
  champSelect: { active: boolean; timeLeft: number; myPick: number; myBan: number; bans: number[]; myTeam: Array<{ position: string; championId: number }> } | null
  readyCheck: { state: string; playerResponse: string } | null
  rewards: { championShards: number; keys: number; chests: number; orbs: number; total: number }
  missions: { available: number; completed: number }
  update: RiotUpdateState
  gameProcess: LcuGameProcess
}

export interface LcuLiveState {
  connected: boolean
  phase: string
  readyCheck: { state: string; playerResponse: string } | null
  champSelect: LcuLiveChampSelect | null
  lobby: Record<string, unknown> | null
  session: Record<string, unknown> | null
  gameProcess: LcuGameProcess
}

export interface LcuActionOutcome {
  ok: boolean
  status: number
  message: string
  data: unknown
}

interface Credentials { port: number; token: string }

const EMPTY_GAME: LcuGameProcess = { running: false, pid: null, path: null, gameId: null, detectedAt: null }

export class LcuService {
  private readonly platform = createPlatformAdapter()
  private readonly updates = new RiotUpdateMonitor()
  private cachedCredentials: { value: Credentials; at: number } | null = null
  private cachedSummoner: { value: Record<string, unknown>; at: number } | null = null
  private cachedChampionSummary: { value: Map<number, LcuChampionSummary>; at: number } | null = null

  private async scanCredentials(): Promise<Credentials | null> {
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
    for (const record of await this.platform.listProcesses()) {
      if (!/leagueclientux/i.test(`${record.name} ${record.commandLine}`)) continue
      const args = parseCommandLineArguments(record.commandLine)
      const port = Number(argumentValue(args, 'app-port'))
      const token = argumentValue(args, 'remoting-auth-token')
      if (Number.isInteger(port) && port > 0 && token) return { port, token }
    }
    return null
  }

  async credentials(force = false): Promise<Credentials | null> {
    if (!force && this.cachedCredentials && Date.now() - this.cachedCredentials.at < 15_000) return this.cachedCredentials.value
    const value = await this.scanCredentials()
    this.cachedCredentials = value ? { value, at: Date.now() } : null
    return value
  }

  private invalidateCredentials(): void {
    this.cachedCredentials = null
    this.cachedSummoner = null
  }

  private requestRaw<T>(credentials: Credentials, path: string, method = 'GET', body?: unknown): Promise<{ status: number; data: T | null; error: string | null }> {
    return new Promise((resolve) => {
      const payload = body === undefined ? null : Buffer.from(JSON.stringify(body))
      const headers: Record<string, string | number> = {
        authorization: `Basic ${Buffer.from(`riot:${credentials.token}`).toString('base64')}`,
        accept: 'application/json',
      }
      if (payload) {
        headers['content-type'] = 'application/json'
        headers['content-length'] = payload.length
      }
      const request = https.request({
        hostname: '127.0.0.1',
        port: credentials.port,
        path,
        method,
        rejectUnauthorized: false,
        timeout: 4500,
        headers,
      }, (response) => {
        const chunks: Buffer[] = []
        response.on('data', (chunk: Buffer) => chunks.push(chunk))
        response.on('end', () => {
          const status = response.statusCode ?? 0
          const text = Buffer.concat(chunks).toString('utf8')
          let data: T | null = null
          try { data = text ? JSON.parse(text) as T : null } catch { data = null }
          if (status === 401 || status === 403) this.invalidateCredentials()
          const error = status >= 200 && status < 300
            ? null
            : data && typeof data === 'object' && 'message' in data
              ? String((data as Record<string, unknown>).message)
              : `HTTP ${status}`
          resolve({ status, data, error })
        })
      })
      request.on('timeout', () => { request.destroy(); resolve({ status: 0, data: null, error: 'League client request timed out.' }) })
      request.on('error', (error) => { this.invalidateCredentials(); resolve({ status: 0, data: null, error: error.message }) })
      if (payload) request.write(payload)
      request.end()
    })
  }

  private async request<T>(credentials: Credentials, path: string): Promise<T | null> {
    const result = await this.requestRaw<T>(credentials, path)
    return result.status >= 200 && result.status < 300 ? result.data : null
  }

  async mutate(method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<LcuActionOutcome> {
    const credentials = await this.credentials()
    if (!credentials) return { ok: false, status: 0, message: 'League client not detected. Open the League client first.', data: null }
    const result = await this.requestRaw(credentials, path, method, body)
    if (result.status >= 200 && result.status < 300) return { ok: true, status: result.status, message: 'OK', data: result.data }
    if (result.status === 0 && result.error) return { ok: false, status: 0, message: result.error, data: null }
    return { ok: false, status: result.status, message: result.error ?? `League client returned HTTP ${result.status}.`, data: result.data }
  }

  async detectGameProcess(): Promise<LcuGameProcess> {
    const records = await this.platform.listProcesses()
    for (const record of records) {
      const haystack = `${record.name} ${record.commandLine}`
      if (!/leagueoflegends/i.test(haystack)) continue
      if (/leagueclient/i.test(haystack)) continue
      const gameId = Number(haystack.match(/-GameID=(\d+)/i)?.[1] ?? 0) || null
      return { running: true, pid: record.pid, path: record.name || record.commandLine.split(/\s+/)[0] || null, gameId, detectedAt: new Date().toISOString() }
    }
    return EMPTY_GAME
  }

  private async getSummoner(credentials: Credentials): Promise<Record<string, unknown> | null> {
    if (this.cachedSummoner && Date.now() - this.cachedSummoner.at < 60_000) return this.cachedSummoner.value
    const value = await this.request<Record<string, unknown>>(credentials, '/lol-summoner/v1/current-summoner')
    if (value) this.cachedSummoner = { value, at: Date.now() }
    return value
  }

  private async getPickableChampionIds(credentials: Credentials): Promise<number[]> {
    const value = await this.request<number[]>(credentials, '/lol-champ-select/v1/pickable-champion-ids')
    return Array.isArray(value) ? value.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0) : []
  }

  private async parseChampSelect(credentials: Credentials, raw: Record<string, unknown> | null): Promise<LcuLiveChampSelect | null> {
    if (!raw) return null
    const actionGroups = Array.isArray(raw.actions) ? raw.actions as unknown[] : []
    const actions: LcuChampSelectAction[] = []
    for (const group of actionGroups) {
      const list = Array.isArray(group) ? group : [group]
      for (const item of list) {
        if (!item || typeof item !== 'object') continue
        const value = item as Record<string, unknown>
        actions.push({
          id: Number(value.id ?? 0),
          actorCellId: Number(value.actorCellId ?? -1),
          championId: Number(value.championId ?? 0),
          completed: Boolean(value.completed),
          isInProgress: Boolean(value.isInProgress),
          type: String(value.type ?? ''),
          pickTurn: Number(value.pickTurn ?? 0),
        })
      }
    }
    const timer = raw.timer && typeof raw.timer === 'object' ? raw.timer as Record<string, unknown> : {}
    const team = (value: unknown) => (Array.isArray(value) ? value as Record<string, unknown>[] : []).map((member) => ({
      cellId: Number(member.cellId ?? -1),
      summonerId: Number(member.summonerId ?? 0),
      championId: Number(member.championId ?? 0),
      assignedPosition: String(member.assignedPosition ?? ''),
    }))
    const bans: number[] = []
    const bansValue = raw.bans
    if (Array.isArray(bansValue)) {
      for (const item of bansValue) {
        if (!item || typeof item !== 'object') continue
        const id = Number((item as Record<string, unknown>).championId ?? 0)
        if (id > 0) bans.push(id)
      }
    } else if (bansValue && typeof bansValue === 'object') {
      const value = bansValue as Record<string, unknown>
      for (const key of ['myTeamBans', 'theirTeamBans']) {
        const list = value[key]
        if (!Array.isArray(list)) continue
        for (const item of list) {
          if (!item || typeof item !== 'object') continue
          const id = Number((item as Record<string, unknown>).championId ?? 0)
          if (id > 0) bans.push(id)
        }
      }
    }
    for (const action of actions) if (action.type === 'ban' && action.championId > 0) bans.push(action.championId)
    return {
      active: true,
      localPlayerCellId: Number(raw.localPlayerCellId ?? -1),
      phase: String(timer.phase ?? 'BAN_PICK'),
      timeLeft: Math.max(0, Math.round(Number(timer.adjustedTimeLeftInPhase ?? 0) / 1000)),
      totalTime: Math.max(0, Math.round(Number(timer.totalTimeInPhase ?? 0) / 1000)),
      actions,
      myTeam: team(raw.myTeam),
      theirTeam: team(raw.theirTeam),
      bans: Array.from(new Set(bans)),
      pickableChampionIds: await this.getPickableChampionIds(credentials),
    }
  }

  async live(): Promise<LcuLiveState> {
    const gameProcess = await this.detectGameProcess()
    const credentials = await this.credentials()
    if (!credentials) return { connected: false, phase: 'None', readyCheck: null, champSelect: null, lobby: null, session: null, gameProcess }
    const [phaseRaw, readyRaw, champRaw, lobbyRaw, sessionRaw] = await Promise.all([
      this.request<string>(credentials, '/lol-gameflow/v1/gameflow-phase'),
      this.request<Record<string, unknown>>(credentials, '/lol-matchmaking/v1/ready-check'),
      this.request<Record<string, unknown>>(credentials, '/lol-champ-select/v1/session'),
      this.request<Record<string, unknown>>(credentials, '/lol-lobby/v2/lobby'),
      this.request<Record<string, unknown>>(credentials, '/lol-gameflow/v1/session'),
    ])
    return {
      connected: true,
      phase: typeof phaseRaw === 'string' ? phaseRaw : 'None',
      readyCheck: readyRaw ? { state: String(readyRaw.state ?? 'None'), playerResponse: String(readyRaw.playerResponse ?? 'None') } : null,
      champSelect: await this.parseChampSelect(credentials, champRaw),
      lobby: lobbyRaw,
      session: sessionRaw,
      gameProcess,
    }
  }

  async acceptReadyCheck(): Promise<LcuActionOutcome> {
    return this.mutate('POST', '/lol-matchmaking/v1/ready-check/accept')
  }

  async declineReadyCheck(): Promise<LcuActionOutcome> {
    return this.mutate('POST', '/lol-matchmaking/v1/ready-check/decline')
  }

  async getRunePages(): Promise<LcuRunePage[]> {
    const credentials = await this.credentials()
    if (!credentials) return []
    const pages = await this.request<LcuRunePage[]>(credentials, '/lol-perks/v1/pages')
    return Array.isArray(pages) ? pages : []
  }

  async getCurrentRunePage(): Promise<LcuRunePage | null> {
    const credentials = await this.credentials()
    if (!credentials) return null
    return this.request<LcuRunePage>(credentials, '/lol-perks/v1/currentpage')
  }

  async selectRunePage(pageId: number): Promise<LcuActionOutcome> {
    return this.mutate('PUT', '/lol-perks/v1/currentpage', pageId)
  }

  private async championSummary(championId: number): Promise<LcuChampionSummary | null> {
    if (!this.cachedChampionSummary || Date.now() - this.cachedChampionSummary.at > 10 * 60_000) {
      const credentials = await this.credentials()
      if (!credentials) return null
      const raw = await this.request<Array<Record<string, unknown>>>(credentials, '/lol-game-data/assets/v1/champion-summary.json')
      if (Array.isArray(raw)) {
        const summary = new Map<number, LcuChampionSummary>()
        for (const entry of raw) {
          const id = Number(entry.id ?? 0)
          if (id > 0) summary.set(id, { id, name: String(entry.name ?? `Champion ${id}`), roles: Array.isArray(entry.roles) ? entry.roles.map(String) : [] })
        }
        this.cachedChampionSummary = { value: summary, at: Date.now() }
      }
    }
    return this.cachedChampionSummary?.value.get(championId) ?? null
  }

  async applyRunesForChampion(championId: number, role?: string, override?: LcuRuneOverride): Promise<LcuRuneApplyOutcome> {
    const pages = await this.getRunePages()
    const recommended = pages.find((entry) => Number(entry.recommendationChampionId) === championId && entry.isValid)
      ?? pages.find((entry) => Number(entry.recommendationChampionId) === championId)
    if (recommended) {
      if (recommended.current) return { ok: true, status: 200, message: `${recommended.name} is already selected.`, page: recommended }
      const result = await this.selectRunePage(recommended.id)
      return { ok: result.ok, status: result.status, message: result.ok ? `Selected ${recommended.name}.` : result.message, page: recommended }
    }

    const summary = await this.championSummary(championId)
    const roleKey = normalizeRuneRole(role, summary?.roles ?? [])
    const pageName = `RiftPilot - ${summary?.name ?? `Champion ${championId}`} - ${roleKey}${override ? ' - custom' : ''}`
    const existing = pages.find((entry) => entry.name === pageName && entry.isValid)
    if (existing) {
      if (existing.current) return { ok: true, status: 200, message: `${existing.name} is already selected.`, page: existing }
      const result = await this.selectRunePage(existing.id)
      return { ok: result.ok, status: result.status, message: result.ok ? `Selected ${existing.name}.` : result.message, page: existing }
    }

    const preset = override ?? RUNE_PRESETS[roleKey] ?? RUNE_PRESETS.MID
    if (!preset) return { ok: false, status: 500, message: `No rune preset for role ${roleKey}.`, page: null }
    const created = await this.mutate('POST', '/lol-perks/v1/pages', {
      name: pageName,
      primaryStyleId: preset.primaryStyleId,
      subStyleId: preset.subStyleId,
      selectedPerkIds: preset.selectedPerkIds,
      current: false,
    })
    const page = created.data as LcuRunePage | null
    if (!created.ok || !page?.id) return { ok: false, status: created.status, message: created.message || `Could not create a rune page for ${championId}.`, page: null }
    const selected = await this.selectRunePage(page.id)
    const presetLabel = 'label' in preset ? preset.label : 'custom override'
    return { ok: selected.ok, status: selected.status, message: selected.ok ? `Selected ${pageName} (${presetLabel}).` : selected.message, page }
  }

  async pickChampion(actionId: number, championId: number): Promise<LcuActionOutcome> {
    return this.mutate('PATCH', `/lol-champ-select/v1/session/actions/${actionId}`, { championId, completed: true })
  }

  async hoverChampion(actionId: number, championId: number): Promise<LcuActionOutcome> {
    return this.mutate('PATCH', `/lol-champ-select/v1/session/actions/${actionId}`, { championId })
  }

  async startMatchmaking(queueId: number): Promise<LcuActionOutcome> {
    if (!Number.isInteger(queueId) || queueId <= 0) return { ok: false, status: 0, message: 'Choose a matchmaking queue first.', data: null }
    const credentials = await this.credentials()
    if (!credentials) return { ok: false, status: 0, message: 'League client not detected. Open the League client first.', data: null }
    const lobby = await this.request<Record<string, unknown>>(credentials, '/lol-lobby/v2/lobby')
    const lobbyQueueId = Number(((lobby?.gameConfig as Record<string, unknown> | undefined)?.queueId) ?? 0)
    if (lobby && lobbyQueueId !== queueId) {
      const left = await this.mutate('DELETE', '/lol-lobby/v2/lobby')
      if (!left.ok && left.status !== 404) return left
    }
    if (!lobby || lobbyQueueId !== queueId) {
      const created = await this.mutate('POST', '/lol-lobby/v2/lobby', { queueId })
      if (!created.ok) return created
    }
    return this.mutate('POST', '/lol-lobby/v2/lobby/matchmaking/search')
  }

  async leaveLobby(): Promise<LcuActionOutcome> {
    return this.mutate('DELETE', '/lol-lobby/v2/lobby')
  }

  async startCustomGame(): Promise<LcuActionOutcome> {
    return this.mutate('POST', '/lol-lobby/v1/lobby/custom/start-champ-select')
  }

  async closeGameClient(pid?: number | null): Promise<LcuActionOutcome> {
    const game = pid ? { running: true, pid } : await this.detectGameProcess()
    if (!game.running || !game.pid) return { ok: false, status: 0, message: 'No League game process detected.', data: null }
    try {
      if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(game.pid), '/T', '/F'], { timeout: 5000 })
      else process.kill(game.pid, 'SIGTERM')
      return { ok: true, status: 0, message: `Closed game process ${game.pid}.`, data: { pid: game.pid } }
    } catch (error) {
      return { ok: false, status: 0, message: error instanceof Error ? error.message : 'Could not close the game process.', data: { pid: game.pid } }
    }
  }

  async gameResult(gameId: number, puuid?: string): Promise<{ win: boolean | null; endOfGameResult: string }> {
    const credentials = await this.credentials()
    if (!credentials || !gameId) return { win: null, endOfGameResult: '' }
    const summoner = puuid ? null : await this.getSummoner(credentials)
    const localPuuid = puuid ?? String(summoner?.puuid ?? '')
    if (!localPuuid) return { win: null, endOfGameResult: '' }
    const history = await this.request<Record<string, unknown>>(credentials, `/lol-match-history/v1/products/lol/${encodeURIComponent(localPuuid)}/matches?begIndex=0&endIndex=5`)
    const gamesWrapper = history?.games as Record<string, unknown> | undefined
    const games = Array.isArray(gamesWrapper) ? gamesWrapper as Record<string, unknown>[] : Array.isArray(gamesWrapper?.games) ? gamesWrapper.games as Record<string, unknown>[] : []
    const game = games.find((entry) => Number(entry.gameId ?? 0) === gameId)
    if (!game) return { win: null, endOfGameResult: '' }
    const identities = Array.isArray(game.participantIdentities) ? game.participantIdentities as Record<string, unknown>[] : []
    const identity = identities.find((entry) => String((entry.player as Record<string, unknown> | undefined)?.puuid ?? '') === localPuuid)
    const participants = Array.isArray(game.participants) ? game.participants as Record<string, unknown>[] : []
    const participant = participants.find((entry) => Number(entry.participantId ?? 0) === Number(identity?.participantId ?? 0)) ?? participants[0]
    const stats = participant?.stats as Record<string, unknown> | undefined
    return { win: typeof stats?.win === 'boolean' ? stats.win : null, endOfGameResult: String(game.endOfGameResult ?? '') }
  }

  async snapshot(): Promise<LcuSnapshot> {
    const checkedAt = new Date().toISOString()
    const update = this.updates.read()
    const gameProcess = await this.detectGameProcess()
    const empty: LcuSnapshot = {
      connected: false, checkedAt, summoner: null, rank: null, mastery: [], ownedChampions: 0, ownedChampionIds: [],
      currencies: { rp: null, blueEssence: null }, matches: [], phase: 'None', region: null, friends: [], lobby: null,
      champSelect: null, readyCheck: null, rewards: { championShards: 0, keys: 0, chests: 0, orbs: 0, total: 0 },
      missions: { available: 0, completed: 0 }, update, gameProcess,
    }
    const credentials = await this.credentials()
    if (!credentials) return empty

    const [summonerRaw, rankedRaw, masteryRaw, ownedRaw, lootRaw, phaseRaw, regionRaw, friendsRaw, lobbyRaw, champRaw, readyRaw, missionsRaw] = await Promise.all([
      this.request<Record<string, unknown>>(credentials, '/lol-summoner/v1/current-summoner'),
      this.request<Record<string, unknown>>(credentials, '/lol-ranked/v1/current-ranked-stats'),
      this.request<Array<Record<string, unknown>>>(credentials, '/lol-champion-mastery/v1/local-player/champion-mastery'),
      this.request<Array<Record<string, unknown>>>(credentials, '/lol-champions/v1/owned-champions-minimal'),
      this.request<Array<Record<string, unknown>>>(credentials, '/lol-loot/v1/player-loot'),
      this.request<string>(credentials, '/lol-gameflow/v1/gameflow-phase'),
      this.request<Record<string, unknown>>(credentials, '/riotclient/region-locale'),
      this.request<Array<Record<string, unknown>>>(credentials, '/lol-chat/v1/friends'),
      this.request<Record<string, unknown>>(credentials, '/lol-lobby/v2/lobby'),
      this.request<Record<string, unknown>>(credentials, '/lol-champ-select/v1/session'),
      this.request<Record<string, unknown>>(credentials, '/lol-matchmaking/v1/ready-check'),
      this.request<Array<Record<string, unknown>>>(credentials, '/lol-missions/v1/missions'),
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

    const friends = (friendsRaw ?? []).map((entry) => ({
      name: String(entry.gameName ?? entry.name ?? 'Friend'),
      tag: String(entry.gameTag ?? ''),
      availability: String(entry.availability ?? 'offline'),
      gameStatus: String((entry.lol as Record<string, unknown> | undefined)?.gameStatus ?? 'outOfGame'),
      championId: Number((entry.lol as Record<string, unknown> | undefined)?.championId ?? 0) || 0,
    }))
    const lobby = lobbyRaw ? {
      queueId: Number((lobbyRaw.gameConfig as Record<string, unknown> | undefined)?.queueId ?? 0),
      isCustom: Boolean(lobbyRaw.isCustom),
      members: Number((lobbyRaw.members as unknown[] | undefined)?.length ?? 0),
      invitations: Number((lobbyRaw.invitations as unknown[] | undefined)?.length ?? 0),
    } : null
    let champSelect: LcuSnapshot['champSelect'] = null
    if (champRaw) {
      const localCell = Number(champRaw.localPlayerCellId ?? -1)
      const myTeam = Array.isArray(champRaw.myTeam) ? champRaw.myTeam as Array<Record<string, unknown>> : []
      const actions = Array.isArray(champRaw.actions) ? (champRaw.actions as Array<Array<Record<string, unknown>>>).flat() : []
      const mine = actions.filter((action) => Number(action.actorCellId ?? -1) === localCell && action.isInProgress)
      const timer = champRaw.timer as Record<string, unknown> | undefined
      const bans: number[] = []
      if (Array.isArray(champRaw.bans)) {
        for (const ban of champRaw.bans) {
          if (!ban || typeof ban !== 'object') continue
          const id = Number((ban as Record<string, unknown>).championId ?? 0)
          if (id > 0) bans.push(id)
        }
      } else if (champRaw.bans && typeof champRaw.bans === 'object') {
        const value = champRaw.bans as Record<string, unknown>
        for (const key of ['myTeamBans', 'theirTeamBans']) {
          const list = value[key]
          if (!Array.isArray(list)) continue
          for (const ban of list) {
            if (!ban || typeof ban !== 'object') continue
            const id = Number((ban as Record<string, unknown>).championId ?? 0)
            if (id > 0) bans.push(id)
          }
        }
      }
      champSelect = {
        active: true,
        timeLeft: Math.max(0, Math.round(Number(timer?.adjustedTimeLeftInPhase ?? timer?.timeLeftInPhase ?? 0) / 1000)),
        myPick: Number(mine.find((action) => action.type === 'pick')?.championId ?? 0),
        myBan: Number(mine.find((action) => action.type === 'ban')?.championId ?? 0),
        bans,
        myTeam: myTeam.map((member) => ({ position: String(member.assignedPosition ?? ''), championId: Number(member.championId ?? 0) })),
      }
    }
    const readyCheck = readyRaw ? { state: String(readyRaw.state ?? 'None'), playerResponse: String(readyRaw.playerResponse ?? 'None') } : null
    const rewards = { championShards: 0, keys: 0, chests: 0, orbs: 0, total: 0 }
    for (const entry of lootRaw ?? []) {
      const type = String(entry.type ?? '').toUpperCase()
      const name = String(entry.lootName ?? '').toUpperCase()
      rewards.total += 1
      if (type.includes('CHAMPION') || name.includes('CHAMPION')) rewards.championShards += 1
      if (name.includes('KEY')) rewards.keys += 1
      if (name.includes('CHEST') || name.includes('CAPSULE')) rewards.chests += 1
      if (name.includes('ORB')) rewards.orbs += 1
    }
    const missionsArray = Array.isArray(missionsRaw) ? missionsRaw : []
    const missions = { available: missionsArray.filter((mission) => String(mission.status ?? '').toUpperCase() !== 'COMPLETED').length, completed: missionsArray.filter((mission) => String(mission.status ?? '').toUpperCase() === 'COMPLETED').length }

    return {
      connected: true, checkedAt, summoner, rank, mastery, ownedChampions: ownedRaw?.length ?? 0,
      ownedChampionIds: (ownedRaw ?? []).map((entry) => Number(entry.id ?? 0)).filter((id) => id > 0), currencies, matches,
      phase: typeof phaseRaw === 'string' ? phaseRaw : 'None', region: summoner.region || null, friends, lobby, champSelect,
      readyCheck, rewards, missions, update, gameProcess,
    }
  }
}
