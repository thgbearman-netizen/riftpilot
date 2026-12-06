import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import type {
  LcuActionResult,
  LcuAutomationAction,
  LcuAutomationConfig,
  LcuAutomationState,
  LcuManualAction,
} from '@riftpilot/shared'
import { LcuService, type LcuLiveState } from './service.ts'

const DEFAULT_CONFIG: LcuAutomationConfig = {
  enabled: false,
  autoAccept: true,
  autoPick: true,
  autoBan: true,
  autoQueue: false,
  autoRunes: true,
  afkGuard: false,
  afkIntervalMs: 20000,
  afkClickX: 960,
  afkClickY: 600,
  autoExit: false,
  exitOnWin: true,
  exitOnLoss: true,
  queueId: 400,
  pickChampionIds: [],
  banChampionIds: [],
  runeOverrides: {},
  acceptDelayMs: 350,
  actionDelayMs: 800,
  exitDelayMs: 5000,
}

const POST_GAME_PHASES = new Set(['WaitingForStats', 'PreEndOfGame', 'EndOfGame'])
const execFileAsync = promisify(execFile)

const EMPTY_STATE = (config: LcuAutomationConfig): LcuAutomationState => ({
  enabled: config.enabled,
  connected: false,
  phase: 'None',
  checkedAt: new Date().toISOString(),
  config,
  game: { running: false, pid: null, path: null, gameId: null, detectedAt: null },
  readyCheck: null,
  champSelect: null,
  runes: null,
  afk: null,
  penalty: null,
  lobby: null,
  lastAction: null,
  recentActions: [],
  lastError: null,
})

function clamp(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, Math.round(parsed)))
}

function numberList(value: unknown, fallback: number[]): number[] {
  if (!Array.isArray(value)) return fallback
  return Array.from(new Set(value.map((entry) => Number(entry)).filter((entry) => Number.isInteger(entry) && entry > 0))).slice(0, 10)
}

function sanitizeRuneOverrides(value: unknown, fallback: LcuAutomationConfig['runeOverrides']): LcuAutomationConfig['runeOverrides'] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fallback
  const result: LcuAutomationConfig['runeOverrides'] = {}
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    const championId = Number(key)
    if (!Number.isInteger(championId) || championId <= 0 || !raw || typeof raw !== 'object') continue
    const entry = raw as Record<string, unknown>
    const primaryStyleId = Number(entry.primaryStyleId)
    const subStyleId = Number(entry.subStyleId)
    const selectedPerkIds = numberList(entry.selectedPerkIds, [])
    if (primaryStyleId <= 0 || subStyleId <= 0 || selectedPerkIds.length !== 9) continue
    result[String(championId)] = { primaryStyleId, subStyleId, selectedPerkIds }
  }
  return result
}

function sanitizeConfig(value: Partial<LcuAutomationConfig> | null | undefined, fallback: LcuAutomationConfig): LcuAutomationConfig {
  const input = value ?? {}
  return {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : fallback.enabled,
    autoAccept: typeof input.autoAccept === 'boolean' ? input.autoAccept : fallback.autoAccept,
    autoPick: typeof input.autoPick === 'boolean' ? input.autoPick : fallback.autoPick,
    autoBan: typeof input.autoBan === 'boolean' ? input.autoBan : fallback.autoBan,
    autoQueue: typeof input.autoQueue === 'boolean' ? input.autoQueue : fallback.autoQueue,
    autoRunes: typeof input.autoRunes === 'boolean' ? input.autoRunes : fallback.autoRunes,
    afkGuard: typeof input.afkGuard === 'boolean' ? input.afkGuard : fallback.afkGuard,
    afkIntervalMs: clamp(input.afkIntervalMs, fallback.afkIntervalMs, 1000, 120000),
    afkClickX: clamp(input.afkClickX, fallback.afkClickX, 0, 10000),
    afkClickY: clamp(input.afkClickY, fallback.afkClickY, 0, 10000),
    autoExit: typeof input.autoExit === 'boolean' ? input.autoExit : fallback.autoExit,
    exitOnWin: typeof input.exitOnWin === 'boolean' ? input.exitOnWin : fallback.exitOnWin,
    exitOnLoss: typeof input.exitOnLoss === 'boolean' ? input.exitOnLoss : fallback.exitOnLoss,
    queueId: clamp(input.queueId, fallback.queueId, 0, 9999),
    pickChampionIds: numberList(input.pickChampionIds, fallback.pickChampionIds),
    banChampionIds: numberList(input.banChampionIds, fallback.banChampionIds),
    runeOverrides: sanitizeRuneOverrides(input.runeOverrides, fallback.runeOverrides),
    acceptDelayMs: clamp(input.acceptDelayMs, fallback.acceptDelayMs, 0, 10_000),
    actionDelayMs: clamp(input.actionDelayMs, fallback.actionDelayMs, 0, 10_000),
    exitDelayMs: clamp(input.exitDelayMs, fallback.exitDelayMs, 0, 60_000),
  }
}

export class LcuAutomationService {
  private readonly configPath: string
  private config: LcuAutomationConfig
  private state: LcuAutomationState
  private timer: NodeJS.Timeout | null = null
  private busy = false
  private lastSignature = ''
  private lastEmitAt = 0
  private lastAction: LcuAutomationAction | null = null
  private recentActions: LcuAutomationAction[] = []
  private lastError: string | null = null
  private lastReadyAttemptAt = 0
  private readyFirstSeenAt = 0
  private lastPickKey = ''
  private lastPickAttemptAt = 0
  private lastPickAppliedKey = ''
  private lastPickAppliedAt = 0
  private lastRuneChampionId = 0
  private lastRuneAttemptAt = 0
  private runeAttempts = 0
  private runePageApplied: LcuAutomationState['runes'] = null
  private afkState: LcuAutomationState['afk'] = null
  private penaltyFromError: LcuAutomationState['penalty'] = null
  private lastAfkNudgeAt = 0
  private afkNudges = 0
  private afkFlip = false
  private lastPhase = 'None'
  private lastBanKey = ''
  private lastBanAttemptAt = 0
  private lastBanAppliedKey = ''
  private lastBanAppliedAt = 0
  private lastBanNoticeKey = ''
  private lastQueueAttemptAt = 0
  private postGameKey = ''
  private postGameFirstSeenAt = 0
  private activeGame: { gameId: number; startedAt: number } | null = null

  constructor(
    private readonly lcu: LcuService,
    userDataDir: string,
    private readonly log: (level: 'info' | 'warn' | 'error', message: string) => void,
    private readonly onChange: (state: LcuAutomationState) => void,
  ) {
    this.configPath = path.join(userDataDir, 'lcu-automation.json')
    this.config = this.loadConfig()
    this.state = EMPTY_STATE(this.config)
  }

  private loadConfig(): LcuAutomationConfig {
    try {
      const raw = JSON.parse(readFileSync(this.configPath, 'utf8')) as Partial<LcuAutomationConfig>
      return sanitizeConfig(raw, DEFAULT_CONFIG)
    } catch {
      return { ...DEFAULT_CONFIG, pickChampionIds: [], banChampionIds: [] }
    }
  }

  private saveConfig(): void {
    try {
      mkdirSync(path.dirname(this.configPath), { recursive: true })
      writeFileSync(this.configPath, JSON.stringify(this.config, null, 2))
    } catch (error) {
      this.log('warn', `Could not persist LCU automation config: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  start(): void {
    if (this.timer) return
    this.timer = setInterval(() => void this.tick(), 1200)
    this.timer.unref?.()
    void this.tick()
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  getState(): LcuAutomationState {
    return this.state
  }

  async refresh(): Promise<LcuAutomationState> {
    await this.tick()
    return this.state
  }

  async updateConfig(patch: Partial<LcuAutomationConfig>): Promise<LcuAutomationState> {
    this.config = sanitizeConfig({ ...this.config, ...patch }, this.config)
    this.saveConfig()
    this.state = { ...this.state, enabled: this.config.enabled, config: this.config }
    this.emit(true)
    await this.refresh()
    return this.state
  }

  async runAction(action: LcuManualAction): Promise<LcuActionResult> {
    let result: { ok: boolean; message: string }
    switch (action.type) {
      case 'accept-ready-check':
        result = await this.lcu.acceptReadyCheck()
        this.pushAction('accept', result.ok, result.ok ? 'Ready check accepted.' : result.message)
        break
      case 'pick': {
        const live = await this.lcu.live()
        const actionId = this.actionIdFor(live, 'pick')
        if (!actionId) {
          result = { ok: false, message: 'No pick action is active in champion select.' }
        } else {
          result = await this.lcu.pickChampion(actionId, action.championId)
        }
        this.pushAction('pick', result.ok, result.ok ? `Locked champion ${action.championId}.` : result.message)
        break
      }
      case 'ban': {
        const live = await this.lcu.live()
        const actionId = this.actionIdFor(live, 'ban')
        if (!actionId) {
          result = { ok: false, message: 'No ban action is active in champion select.' }
        } else {
          result = await this.lcu.pickChampion(actionId, action.championId)
        }
        this.pushAction('ban', result.ok, result.ok ? `Banned champion ${action.championId}.` : result.message)
        break
      }
      case 'apply-runes': {
        const runeResult = await this.lcu.applyRunesForChampion(action.championId, undefined, this.config.runeOverrides[String(action.championId)])
        result = runeResult
        if (runeResult.ok && runeResult.page) {
          this.runePageApplied = { championId: action.championId, pageId: runeResult.page.id, pageName: runeResult.page.name, appliedAt: new Date().toISOString() }
        }
        this.pushAction('runes', result.ok, result.ok ? `Applied ${runeResult.page?.name ?? 'recommended runes'}.` : result.message)
        break
      }
      case 'afk-nudge': {
        const live = await this.lcu.live()
        if (!live.gameProcess.running || !live.gameProcess.pid) {
          result = { ok: false, message: 'No League game process is running.' }
        } else {
          const nudge = await this.nudgeGame(live.gameProcess.pid, live.gameProcess.path)
          result = { ok: nudge.ok, message: nudge.message }
          this.afkState = { enabled: this.config.afkGuard, intervalMs: this.config.afkIntervalMs, lastNudgeAt: new Date().toISOString(), nudges: this.afkNudges + 1, accessibility: nudge.accessibility, lastResult: nudge.message }
          this.afkNudges += 1
        }
        this.pushAction('afk', result.ok, result.message)
        break
      }
      case 'queue':
        result = await this.lcu.startMatchmaking(action.queueId)
        if (result.ok) this.penaltyFromError = null
        else this.notePenalty(result.message)
        this.pushAction('queue', result.ok, result.ok ? `Searching queue ${action.queueId}.` : result.message)
        break
      case 'leave-lobby':
        result = await this.lcu.leaveLobby()
        this.pushAction('leave', result.ok, result.ok ? 'Left the lobby.' : result.message)
        break
      case 'start-custom':
        result = await this.lcu.startCustomGame()
        this.pushAction('queue', result.ok, result.ok ? 'Started the custom lobby.' : result.message)
        break
      case 'close-game':
        result = await this.lcu.closeGameClient()
        this.pushAction('exit', result.ok, result.message)
        break
    }
    await this.refresh()
    return { ok: result.ok, message: result.message, state: this.state }
  }

  private actionIdFor(live: LcuLiveState, type: 'pick' | 'ban'): number | null {
    const select = live.champSelect
    if (!select) return null
    const action = select.actions.find((entry) => entry.actorCellId === select.localPlayerCellId && entry.isInProgress && !entry.completed && entry.type === type)
    return action?.id ?? null
  }

  private pushAction(kind: LcuAutomationAction['kind'], ok: boolean, detail: string): void {
    const action: LcuAutomationAction = { id: randomUUID(), at: new Date().toISOString(), kind, ok, detail }
    this.lastAction = action
    this.recentActions = [action, ...this.recentActions].slice(0, 24)
    if (!ok) this.lastError = detail
    this.log(ok ? 'info' : 'warn', `LCU automation: ${detail}`)
    this.emit(true)
  }

  private emit(force = false): void {
    const signature = JSON.stringify({ ...this.state, checkedAt: undefined })
    const now = Date.now()
    if (!force && signature === this.lastSignature && now - this.lastEmitAt < 5000) return
    this.lastSignature = signature
    this.lastEmitAt = now
    this.onChange(this.state)
  }

  private fromLive(live: LcuLiveState): LcuAutomationState {
    const lobby = live.lobby
    const queueId = Number(((lobby?.gameConfig as Record<string, unknown> | undefined)?.queueId) ?? 0)
    return {
      enabled: this.config.enabled,
      connected: live.connected,
      phase: live.phase,
      checkedAt: new Date().toISOString(),
      config: this.config,
      game: live.gameProcess,
      readyCheck: live.readyCheck,
      champSelect: live.champSelect,
      runes: this.runePageApplied,
      afk: this.afkState,
      penalty: this.penaltyFromError ?? this.detectPenalty(live),
      lobby: lobby ? {
        queueId,
        isCustom: Boolean(lobby.isCustom),
        members: Number((lobby.members as unknown[] | undefined)?.length ?? 0),
        inQueue: live.phase === 'Matchmaking',
      } : null,
      lastAction: this.lastAction,
      recentActions: this.recentActions,
      lastError: this.lastError,
    }
  }

  private async tick(): Promise<void> {
    if (this.busy) return
    this.busy = true
    try {
      const live = await this.lcu.live()
      this.state = this.fromLive(live)
      if (this.config.enabled) await this.runAutomation(live)
      this.state = this.fromLive(live)
      this.emit(false)
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : 'LCU automation tick failed.'
      this.state = { ...this.state, lastError: this.lastError, checkedAt: new Date().toISOString() }
      this.emit(true)
    } finally {
      this.busy = false
    }
  }

  private async runAutomation(live: LcuLiveState): Promise<void> {
    if (!live.connected) return
    if (live.phase === 'ReadyCheck') await this.handleReadyCheck(live)
    else { this.readyFirstSeenAt = 0; this.lastReadyAttemptAt = 0 }
    if (live.phase === 'ChampSelect') {
      if (this.lastPhase !== 'ChampSelect') {
        this.runePageApplied = null
        this.lastRuneChampionId = 0
        this.runeAttempts = 0
        this.lastRuneAttemptAt = 0
        this.lastPickAppliedKey = ''
        this.lastBanAppliedKey = ''
      }
      await this.handleChampSelect(live)
      await this.handleRunes(live)
    } else {
      this.lastPickKey = ''
      this.lastBanKey = ''
      this.lastBanNoticeKey = ''
      this.lastPickAppliedKey = ''
      this.lastBanAppliedKey = ''
      this.lastRuneChampionId = 0
      this.runeAttempts = 0
      this.lastRuneAttemptAt = 0
    }
    if (live.phase === 'Lobby' || (live.phase === 'None' && !live.lobby && !live.champSelect)) await this.handleQueue(live)
    else this.lastQueueAttemptAt = 0
    await this.handleExit(live)
    await this.handleAfkGuard(live)
    this.lastPhase = live.phase
  }

  private async handleReadyCheck(live: LcuLiveState): Promise<void> {
    if (!this.config.autoAccept) return
    const ready = live.readyCheck
    if (!ready || ready.state !== 'InProgress' || ready.playerResponse === 'Accepted') return
    const now = Date.now()
    if (!this.readyFirstSeenAt) this.readyFirstSeenAt = now
    if (now - this.readyFirstSeenAt < this.config.acceptDelayMs) return
    if (now - this.lastReadyAttemptAt < 2000) return
    this.lastReadyAttemptAt = now
    const result = await this.lcu.acceptReadyCheck()
    this.pushAction('accept', result.ok, result.ok ? 'Ready check accepted.' : result.message)
  }

  private blockedChampions(select: NonNullable<LcuLiveState['champSelect']>): Set<number> {
    const blocked = new Set<number>(select.bans)
    for (const action of select.actions) if (action.championId > 0) blocked.add(action.championId)
    for (const member of [...select.myTeam, ...select.theirTeam]) if (member.championId > 0) blocked.add(member.championId)
    return blocked
  }

  private choosePick(select: NonNullable<LcuLiveState['champSelect']>, blocked: Set<number>): number | null {
    const pickable = new Set(select.pickableChampionIds)
    const preferred = this.config.pickChampionIds.find((id) => !blocked.has(id) && pickable.has(id))
    if (preferred) return preferred
    return select.pickableChampionIds.find((id) => !blocked.has(id)) ?? null
  }

  private chooseBan(select: NonNullable<LcuLiveState['champSelect']>, blocked: Set<number>): number | null {
    if (!this.config.banChampionIds.length) return null
    const pickable = new Set(select.pickableChampionIds)
    return this.config.banChampionIds.find((id) => !blocked.has(id) && pickable.has(id)) ?? null
  }

  private async handleChampSelect(live: LcuLiveState): Promise<void> {
    const select = live.champSelect
    if (!select) return
    const mine = select.actions.filter((action) => action.actorCellId === select.localPlayerCellId && action.isInProgress && !action.completed)
    if (!mine.length) return
    const action = mine[0]
    if (!action) return
    const now = Date.now()
    const blocked = this.blockedChampions(select)
    if (action.type === 'ban' && this.config.autoBan) {
      const championId = this.chooseBan(select, blocked)
      if (!championId) {
        const key = `${select.localPlayerCellId}:${action.id}`
        if (this.lastBanNoticeKey !== key) {
          this.lastBanNoticeKey = key
          this.pushAction('error', false, 'Auto-ban is armed but no pickable champion is in your ban list.')
        }
        return
      }
      const key = `${action.id}:${championId}`
      if (this.lastBanAppliedKey === key && now - this.lastBanAppliedAt < 15_000) return
      if (this.lastBanKey === key && now - this.lastBanAttemptAt < 2500) return
      this.lastBanKey = key
      this.lastBanAttemptAt = now
      const result = await this.lcu.pickChampion(action.id, championId)
      if (result.ok) { this.lastBanAppliedKey = key; this.lastBanAppliedAt = now }
      this.pushAction('ban', result.ok, result.ok ? `Banned champion ${championId}.` : result.message)
      return
    }
    if (action.type === 'pick' && this.config.autoPick) {
      const championId = this.choosePick(select, blocked)
      if (!championId) return
      const key = `${action.id}:${championId}`
      if (this.lastPickAppliedKey === key && now - this.lastPickAppliedAt < 15_000) return
      if (this.lastPickKey === key && now - this.lastPickAttemptAt < this.config.actionDelayMs) return
      this.lastPickKey = key
      this.lastPickAttemptAt = now
      const result = await this.lcu.pickChampion(action.id, championId)
      if (result.ok) { this.lastPickAppliedKey = key; this.lastPickAppliedAt = now }
      this.pushAction('pick', result.ok, result.ok ? `Locked champion ${championId}.` : result.message)
    }
  }

  private async handleRunes(live: LcuLiveState): Promise<void> {
    if (!this.config.autoRunes || !live.champSelect) return
    const select = live.champSelect
    const local = select.myTeam.find((member) => member.cellId === select.localPlayerCellId)
    const championId = local?.championId ?? 0
    if (!championId) return
    if (this.runePageApplied?.championId === championId) return
    if (this.lastRuneChampionId !== championId) {
      this.lastRuneChampionId = championId
      this.runeAttempts = 0
      this.lastRuneAttemptAt = 0
    }
    if (this.runeAttempts >= 8) return
    const now = Date.now()
    if (now - this.lastRuneAttemptAt < 900) return
    this.lastRuneAttemptAt = now
    this.runeAttempts += 1
    const result = await this.lcu.applyRunesForChampion(championId, local?.assignedPosition, this.config.runeOverrides[String(championId)])
    if (result.ok && result.page) {
      this.runePageApplied = { championId, pageId: result.page.id, pageName: result.page.name, appliedAt: new Date().toISOString() }
      this.pushAction('runes', true, `Applied ${result.page.name}.`)
    } else if (this.runeAttempts >= 8) {
      this.pushAction('runes', false, result.message)
    }
  }

  private async handleQueue(live: LcuLiveState): Promise<void> {
    if (!this.config.autoQueue) return
    const lobby = live.lobby
    if (!lobby) {
      const now = Date.now()
      if (now - this.lastQueueAttemptAt < 5000) return
      this.lastQueueAttemptAt = now
      const result = await this.lcu.startMatchmaking(this.config.queueId)
      if (result.ok) this.penaltyFromError = null
      else this.notePenalty(result.message)
      this.pushAction('queue', result.ok, result.ok ? `Searching queue ${this.config.queueId}.` : result.message)
      return
    }
    const queueId = Number(((lobby.gameConfig as Record<string, unknown> | undefined)?.queueId) ?? 0)
    if (Boolean(lobby.isCustom) || queueId !== this.config.queueId) return
    const now = Date.now()
    if (now - this.lastQueueAttemptAt < 5000) return
    this.lastQueueAttemptAt = now
    const result = await this.lcu.startMatchmaking(this.config.queueId)
    if (result.ok) this.penaltyFromError = null
    else this.notePenalty(result.message)
    this.pushAction('queue', result.ok, result.ok ? `Searching queue ${this.config.queueId}.` : result.message)
  }

  private notePenalty(message: string): void {
    if (!/leaver|dodge|penalt|low.?priority|queue.?delay|restriction/i.test(message)) return
    const remaining = message.match(/(\d{1,5})\s*(seconds?|secs?|minutes?|mins?)/i)
    const remainingSeconds = remaining ? Number(remaining[1]) * (/minute|min/i.test(remaining[2] ?? '') ? 60 : 1) : null
    this.penaltyFromError = {
      active: true,
      kind: /leaver/i.test(message) ? 'leaver' : /dodge/i.test(message) ? 'dodge' : /low.?priority/i.test(message) ? 'low_priority' : 'restriction',
      message: message.slice(0, 240),
      remainingSeconds,
    }
  }

  private detectPenalty(live: LcuLiveState): LcuAutomationState['penalty'] {
    const pieces: unknown[] = []
    if (live.lobby) {
      for (const key of ['restrictions', 'warnings', 'queueRestrictions']) {
        if (live.lobby[key]) pieces.push(live.lobby[key])
      }
    }
    const sessionDodge = live.session?.gameDodge
    if (sessionDodge) pieces.push(sessionDodge)
    const text = pieces.map((piece) => JSON.stringify(piece)).join(' ')
    if (!text || !/leaver|dodge|penalt|low.?priority|queue.?delay|restriction/i.test(text)) return null
    const remaining = text.match(/(\d{1,5})\s*(seconds?|secs?|minutes?|mins?)/i)
    const remainingSeconds = remaining ? Number(remaining[1]) * (/minute|min/i.test(remaining[2] ?? '') ? 60 : 1) : null
    return {
      active: true,
      kind: /leaver/i.test(text) ? 'leaver' : /dodge/i.test(text) ? 'dodge' : /low.?priority/i.test(text) ? 'low_priority' : 'restriction',
      message: text.slice(0, 240),
      remainingSeconds,
    }
  }

  private async nudgeGame(pid: number, executablePath: string | null): Promise<{ ok: boolean; accessibility: boolean | null; message: string }> {
    if (process.platform === 'win32') {
      this.afkFlip = !this.afkFlip
      const wx = this.config.afkClickX + (this.afkFlip ? 70 : -70)
      const wy = this.config.afkClickY + (this.afkFlip ? -35 : 35)
      const script = "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class RiftPilotInput { [DllImport(\"user32.dll\")] public static extern bool SetCursorPos(int X, int Y); [DllImport(\"user32.dll\")] public static extern void mouse_event(uint dwFlags, uint dx, uint dy, uint dwData, System.UIntPtr dwExtraInfo); [DllImport(\"user32.dll\")] public static extern bool SetForegroundWindow(IntPtr hWnd); }'; $p = Get-Process -Id " + pid + " -ErrorAction SilentlyContinue; if ($p -and $p.MainWindowHandle -ne 0) { [RiftPilotInput]::SetForegroundWindow($p.MainWindowHandle) | Out-Null }; [RiftPilotInput]::SetCursorPos(" + wx + ", " + wy + ") | Out-Null; [RiftPilotInput]::mouse_event(0x0008,0,0,0,[System.UIntPtr]::Zero); [RiftPilotInput]::mouse_event(0x0010,0,0,0,[System.UIntPtr]::Zero); Write-Output 'ok'"
      try {
        await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { timeout: 8000, maxBuffer: 64 * 1024 })
        return { ok: true, accessibility: true, message: `Nudged game ${pid} at ${wx},${wy} (Windows).` }
      } catch (error) {
        return { ok: false, accessibility: null, message: error instanceof Error ? error.message : 'AFK nudge failed on Windows.' }
      }
    }
    if (process.platform !== 'darwin') return { ok: false, accessibility: null, message: 'AFK guard is implemented for macOS and Windows only.' }
    if (executablePath) {
      const marker = executablePath.indexOf('/Contents/MacOS/')
      const appPath = marker > 0 ? executablePath.slice(0, marker) : null
      if (appPath) {
        try { await execFileAsync('/usr/bin/open', ['-a', appPath], { timeout: 3000 }) } catch { try { await execFileAsync('/usr/bin/open', [appPath], { timeout: 3000 }) } catch { /* the game may already be frontmost */ } }
      }
    }
    this.afkFlip = !this.afkFlip
    const x = this.config.afkClickX + (this.afkFlip ? 70 : -70)
    const y = this.config.afkClickY + (this.afkFlip ? -35 : 35)
    const script = "ObjC.import('CoreGraphics'); const ax=$.AXIsProcessTrusted(); const p=$.CGPointMake(" + x + "," + y + "); $.CGWarpMouseCursorPosition(p); const s=$.CGEventSourceCreate($.kCGEventSourceStateHIDSystemState); const d=$.CGEventCreateMouseEvent(s,$.kCGEventRightMouseDown,p,$.kCGMouseButtonRight); const u=$.CGEventCreateMouseEvent(s,$.kCGEventRightMouseUp,p,$.kCGMouseButtonRight); $.CGEventPost($.kCGHIDEventTap,d); $.CGEventPost($.kCGHIDEventTap,u); JSON.stringify({ax,x:" + x + ",y:" + y + "});"
    try {
      const { stdout } = await execFileAsync('/usr/bin/osascript', ['-l', 'JavaScript', '-e', script], { timeout: 5000, maxBuffer: 64 * 1024 })
      const parsed = JSON.parse(stdout.trim()) as { ax?: boolean; x?: number; y?: number }
      return {
        ok: true,
        accessibility: Boolean(parsed.ax),
        message: parsed.ax
          ? `Nudged game ${pid} at ${parsed.x ?? x},${parsed.y ?? y}.`
          : `Moved cursor to ${parsed.x ?? x},${parsed.y ?? y}; Accessibility is not granted, so the right-click may be ignored.`,
      }
    } catch (error) {
      return { ok: false, accessibility: null, message: error instanceof Error ? error.message : 'AFK nudge failed.' }
    }
  }

  private async handleAfkGuard(live: LcuLiveState): Promise<void> {
    if (!this.config.afkGuard) {
      if (this.afkState) this.afkState = { ...this.afkState, enabled: false }
      return
    }
    if (live.phase !== 'InProgress' || !live.gameProcess.running || !live.gameProcess.pid) {
      this.lastAfkNudgeAt = 0
      if (this.afkState && this.afkState.enabled) this.afkState = { ...this.afkState, enabled: false, lastResult: 'Waiting for an in-progress game.' }
      return
    }
    const now = Date.now()
    if (now - this.lastAfkNudgeAt < this.config.afkIntervalMs) return
    this.lastAfkNudgeAt = now
    this.afkNudges += 1
    const result = await this.nudgeGame(live.gameProcess.pid, live.gameProcess.path)
    this.afkState = { enabled: true, intervalMs: this.config.afkIntervalMs, lastNudgeAt: new Date().toISOString(), nudges: this.afkNudges, accessibility: result.accessibility, lastResult: result.message }
    this.pushAction('afk', result.ok, result.message)
  }

  private async handleExit(live: LcuLiveState): Promise<void> {
    const postGame = POST_GAME_PHASES.has(live.phase)
    if (live.phase === 'InProgress' && live.gameProcess.running) {
      if (!this.activeGame || this.activeGame.gameId !== live.gameProcess.gameId) {
        this.activeGame = { gameId: live.gameProcess.gameId ?? 0, startedAt: Date.now() }
      }
    } else if (!postGame && live.phase !== 'InProgress') {
      this.activeGame = null
      this.postGameKey = ''
      this.postGameFirstSeenAt = 0
    }
    if (!postGame || !live.gameProcess.running || !this.config.autoExit) return
    const gameId = this.activeGame?.gameId || live.gameProcess.gameId || 0
    if (!gameId) return
    const key = `${gameId}:${live.phase}`
    if (this.postGameKey !== key) {
      this.postGameKey = key
      this.postGameFirstSeenAt = Date.now()
      return
    }
    if (Date.now() - this.postGameFirstSeenAt < this.config.exitDelayMs) return
    const result = await this.lcu.gameResult(gameId)
    const waited = Date.now() - this.postGameFirstSeenAt
    if (result.win === null && waited < this.config.exitDelayMs + 12_000) return
    const shouldExit = result.win === true ? this.config.exitOnWin : result.win === false ? this.config.exitOnLoss : this.config.exitOnWin && this.config.exitOnLoss
    if (!shouldExit) return
    const closed = await this.lcu.closeGameClient(live.gameProcess.pid)
    this.pushAction('exit', closed.ok, closed.message)
    this.postGameKey = ''
    this.postGameFirstSeenAt = 0
    this.activeGame = null
  }
}
