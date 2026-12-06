import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  CircleOff,
  Clock,
  Crosshair,
  Gamepad2,
  Gauge,
  Play,
  Power,
  Radio,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Swords,
  Target,
  Timer,
  Trophy,
  Users,
  Wand2,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import type { LcuAutomationConfig, LcuAutomationState, LcuManualAction, LcuSnapshot } from '@shared/types'
import { champions } from '@shared/champions'
import { Switch } from '../components/ui/Switch'
import { getErrorMessage, relativeTime } from '../lib/utils'

type Tab = 'flow' | 'champions' | 'queue' | 'profile' | 'advanced'
type ChampionMode = 'pick' | 'ban'

const QUEUES = [
  { id: 400, label: 'Normal Draft', short: 'Draft' },
  { id: 430, label: 'Normal Blind', short: 'Blind' },
  { id: 490, label: 'Quickplay', short: 'Quickplay' },
  { id: 420, label: 'Ranked Solo/Duo', short: 'Solo/Duo' },
  { id: 440, label: 'Ranked Flex', short: 'Flex' },
  { id: 450, label: 'ARAM', short: 'ARAM' },
  { id: 1700, label: 'Arena', short: 'Arena' },
  { id: 1090, label: 'TFT Normal', short: 'TFT' },
  { id: 1100, label: 'TFT Ranked', short: 'TFT Ranked' },
  { id: 700, label: 'Clash', short: 'Clash' },
  { id: 1020, label: 'One for All', short: 'OFA' },
  { id: 1300, label: 'Nexus Blitz', short: 'Blitz' },
  { id: 1400, label: 'Ultimate Spellbook', short: 'Spellbook' },
  { id: 0, label: 'Custom / Practice', short: 'Custom' },
] as const

const MODES = [
  { id: 'normal', title: 'Normal', subtitle: 'Draft, Blind, or Quickplay', queues: [400, 430, 490], icon: Users, tone: 'teal' },
  { id: 'ranked', title: 'Ranked', subtitle: 'Solo/Duo or Flex', queues: [420, 440], icon: Trophy, tone: 'gold' },
  { id: 'aram', title: 'ARAM', subtitle: 'All random, all mid', queues: [450], icon: Sparkles, tone: 'violet' },
  { id: 'arena', title: 'Arena', subtitle: 'Duo survival rounds', queues: [1700], icon: Swords, tone: 'coral' },
] as const

const PHASES = ['Lobby', 'Matchmaking', 'ReadyCheck', 'ChampSelect', 'InProgress', 'EndOfGame']
const POST_GAME = new Set(['WaitingForStats', 'PreEndOfGame', 'EndOfGame'])

function queueName(id: number): string {
  return QUEUES.find((queue) => queue.id === id)?.label ?? `Queue ${id}`
}

function queueShort(id: number): string {
  return QUEUES.find((queue) => queue.id === id)?.short ?? String(id)
}

function championFor(id: number) {
  return champions.find((champion) => champion.key === id)
}

function phaseLabel(phase: string): string {
  if (phase === 'None') return 'Ready'
  if (phase === 'Lobby') return 'Lobby'
  if (phase === 'Matchmaking') return 'In queue'
  if (phase === 'ReadyCheck') return 'Ready check'
  if (phase === 'ChampSelect') return 'Champion select'
  if (POST_GAME.has(phase)) return 'Post-game'
  if (phase === 'InProgress') return 'In game'
  return phase
}

function phaseIndex(phase: string): number {
  if (phase === 'None') return 0
  if (phase === 'Lobby') return 0
  if (phase === 'Matchmaking') return 1
  if (phase === 'ReadyCheck') return 2
  if (phase === 'ChampSelect') return 3
  if (phase === 'InProgress') return 4
  if (POST_GAME.has(phase)) return 5
  return 0
}

export function ControllerPage() {
  const [automation, setAutomation] = useState<LcuAutomationState | null>(null)
  const [snapshot, setSnapshot] = useState<LcuSnapshot | null>(null)
  const [tab, setTab] = useState<Tab>('flow')
  const [championMode, setChampionMode] = useState<ChampionMode>('pick')
  const [championSearch, setChampionSearch] = useState('')
  const [spotlightChampionId, setSpotlightChampionId] = useState(0)
  const [runeOverridesDraft, setRuneOverridesDraft] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const { data: queriedSnapshot } = useQuery<LcuSnapshot>({
    queryKey: ['lcu-snapshot'],
    queryFn: () => window.riftpilot.lcu.snapshot(),
    refetchInterval: 15_000,
    retry: 2,
  })

  useEffect(() => {
    if (queriedSnapshot) setSnapshot(queriedSnapshot)
  }, [queriedSnapshot])

  useEffect(() => {
    let alive = true
    const unsubscribe = window.riftpilot.lcu.onAutomation((state) => {
      if (alive) setAutomation(state)
    })
    void window.riftpilot.lcu.automation()
      .then((state) => { if (alive) setAutomation(state) })
      .catch(() => undefined)
    return () => {
      alive = false
      unsubscribe()
    }
  }, [])

  const config = automation?.config
  useEffect(() => {
    if (config && !runeOverridesDraft) setRuneOverridesDraft(JSON.stringify(config.runeOverrides ?? {}, null, 2))
  }, [config, runeOverridesDraft])

  const saveRuneOverrides = () => {
    try {
      const parsed = JSON.parse(runeOverridesDraft || '{}') as unknown
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Rune overrides must be a JSON object.')
      void update({ runeOverrides: parsed as LcuAutomationConfig['runeOverrides'] })
    } catch {
      toast.error('Rune overrides must be valid JSON keyed by champion ID.')
    }
  }

  const connected = Boolean(automation?.connected)
  const armed = Boolean(config?.enabled)
  const phase = automation?.phase ?? 'None'
  const game = automation?.game
  const select = automation?.champSelect
  const ready = automation?.readyCheck
  const runes = automation?.runes
  const afk = automation?.afk
  const queueId = config?.queueId ?? 400
  const activeMode = MODES.find((mode) => (mode.queues as readonly number[]).includes(queueId))
  const localChampionId = select?.myTeam.find((member) => member.cellId === select.localPlayerCellId)?.championId ?? 0
  const lastAction = automation?.lastAction

  const ownedChampionIds = useMemo(() => new Set(snapshot?.ownedChampionIds ?? []), [snapshot?.ownedChampionIds])
  const championOptions = useMemo(() => {
    const seen = new Set<number>()
    return champions
      .filter((champion) => {
        if (seen.has(champion.key)) return false
        seen.add(champion.key)
        return true
      })
      .slice()
      .sort((left, right) => left.name.localeCompare(right.name))
  }, [champions])

  const filteredChampions = useMemo(() => {
    const query = championSearch.trim().toLowerCase()
    return championOptions
      .filter((champion) => !query || champion.name.toLowerCase().includes(query) || champion.title.toLowerCase().includes(query))
  }, [championOptions, championSearch])

  const selectedPickIds = config?.pickChampionIds ?? []
  const selectedBanIds = config?.banChampionIds ?? []
  const spotlight = championFor(spotlightChampionId) ?? championFor(selectedPickIds[0] ?? 0) ?? championOptions[0]

  const update = async (patch: Partial<LcuAutomationConfig>) => {
    if (!config) return
    setBusy('config')
    try {
      const next = await window.riftpilot.lcu.updateAutomation(patch)
      setAutomation(next)
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setBusy(null)
    }
  }

  const run = async (action: LcuManualAction, label: string) => {
    setBusy(label)
    try {
      const result = await window.riftpilot.lcu.action(action)
      setAutomation(result.state)
      if (result.ok) toast.success(result.message)
      else toast.error(result.message)
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setBusy(null)
    }
  }

  const addChampion = (championId: number, mode: ChampionMode = championMode) => {
    if (!config) return
    if (mode === 'pick') {
      if (selectedPickIds.includes(championId)) { toast.info(`${championFor(championId)?.name ?? 'Champion'} is already in your pick list.`); return }
      void update({ pickChampionIds: [...selectedPickIds, championId].slice(0, 10) })
    } else {
      if (selectedBanIds.includes(championId)) { toast.info(`${championFor(championId)?.name ?? 'Champion'} is already in your ban list.`); return }
      void update({ banChampionIds: [...selectedBanIds, championId].slice(0, 10) })
    }
  }

  const removeChampion = (mode: ChampionMode, championId: number) => {
    if (!config) return
    if (mode === 'pick') void update({ pickChampionIds: selectedPickIds.filter((id) => id !== championId) })
    else void update({ banChampionIds: selectedBanIds.filter((id) => id !== championId) })
  }

  const applyRunes = () => {
    const championId = localChampionId || selectedPickIds[0]
    if (!championId) { toast.error('Pick a champion or add a priority pick first.'); return }
    void run({ type: 'apply-runes', championId }, 'runes')
  }

  return (
    <div className="command-center pilot-page">
      <section className={`pilot-hero ${armed ? 'is-armed' : ''}`}>
        <div className="pilot-hero-glow" />
        <div className="relative z-10 flex flex-col justify-between gap-6 xl:flex-row xl:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="hud-label">RiftPilot autopilot</span>
              <span className={`pilot-live-dot ${connected ? 'is-live' : ''}`} />
              <span className="text-[9px] text-[#8b94ab]">{connected ? 'Local client connected' : 'Waiting for League client'}</span>
            </div>
            <h1 className="mt-2 max-w-3xl font-display text-[34px] font-black leading-[0.96] tracking-[-0.06em] text-white max-sm:text-[28px]">Play faster.<br /><span className="pilot-gradient-text">Stay in control.</span></h1>
            <p className="mt-3 max-w-xl text-[11px] leading-relaxed text-[#8b94ab]">Accept, pick, ban, runes, queue, and post-game exit run on your terms. Arm only what you want; every action is visible and reversible.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Pill active={connected} icon={<Radio size={11} />}>{connected ? 'LCU linked' : 'Waiting for LCU'}</Pill>
              <Pill active={phase !== 'None'} icon={<Activity size={11} />}>{phaseLabel(phase)}</Pill>
              <Pill active={Boolean(automation?.lobby)} icon={<Users size={11} />}>{automation?.lobby ? queueShort(automation.lobby.queueId) : 'No lobby'}</Pill>
              <Pill active={Boolean(game?.running)} icon={<Gamepad2 size={11} />}>{game?.running ? `Game ${game.gameId ?? ''}` : 'No game process'}</Pill>
              {automation?.penalty?.active ? <span className="pilot-pill is-danger"><AlertTriangle size={11} />{automation.penalty.kind.replaceAll('_', ' ')}</span> : null}
            </div>
          </div>
          <div className={`pilot-arm ${armed ? 'is-armed' : ''}`}>
            <div>
              <div className="hud-label">Master arm</div>
              <div className="mt-1 flex items-center gap-2"><Power size={15} className={armed ? 'text-[#ffd979]' : 'text-[#778096]'} /><span className="font-display text-[15px] font-bold text-white">{armed ? 'Autopilot armed' : 'All actions paused'}</span></div>
              <div className="mt-1 text-[9px] text-[#778096]">{armed ? 'Modules run on the next LCU poll.' : 'Manual buttons still work while paused.'}</div>
            </div>
            <Switch checked={armed} disabled={!config || busy === 'config'} onCheckedChange={(value) => void update({ enabled: value })} />
          </div>
        </div>
        {armed ? <div className="pilot-warning"><AlertTriangle size={14} /><span>LCU automation is live. Riot’s local API is unsupported; use only on accounts you own.</span></div> : null}
        {automation?.penalty?.active ? <div className="pilot-warning pilot-warning-danger"><AlertTriangle size={14} /><span><strong className="uppercase tracking-wider">{automation.penalty.kind.replaceAll('_', ' ')}</strong> · {automation.penalty.message}{automation.penalty.remainingSeconds ? ` · ~${Math.ceil(automation.penalty.remainingSeconds / 60)} min` : ''}</span></div> : null}
      </section>

      <div className="pilot-tabs" role="tablist" aria-label="Autopilot sections">
        {([
          ['flow', 'Flow', Activity],
          ['champions', 'Champions', Crosshair],
          ['queue', 'Queue', Play],
          ['profile', 'Profile', Users],
          ['advanced', 'Advanced', Gauge],
        ] as const).map(([id, label, Icon]) => (
          <button key={id} className={`pilot-tab ${tab === id ? 'is-active' : ''}`} onClick={() => setTab(id)} role="tab" aria-selected={tab === id}>
            <Icon size={13} />{label}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-2">
          <button className="pilot-icon-btn" onClick={() => void window.riftpilot.lcu.automation().then(setAutomation).catch(() => undefined)} aria-label="Refresh automation state"><RefreshCw size={13} /></button>
          <span className="hidden text-[9px] text-[#778096] sm:inline">{automation?.checkedAt ? `Checked ${relativeTime(automation.checkedAt)}` : 'Waiting for first poll'}</span>
        </div>
      </div>

      {tab === 'flow' ? (
        <div className="pilot-grid">
          <section className="pilot-card pilot-span-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><div className="hud-label">Live flight</div><div className="mt-1 font-display text-[24px] font-black tracking-[-0.05em] text-white">{phaseLabel(phase)}</div></div>
              <div className="flex items-center gap-2"><span className={`pilot-live-dot ${connected ? 'is-live' : ''}`} /><span className="text-[10px] text-[#aeb6c8]">{connected ? 'Watching this client' : 'Open League to connect'}</span></div>
            </div>
            <PhaseRail phase={phase} />
            <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-3">
              <Metric icon={<CheckCircle2 size={15} />} label="Ready check" value={ready ? `${ready.state} · ${ready.playerResponse}` : 'Idle'} tone={ready?.state === 'InProgress' ? 'gold' : 'muted'} />
              <Metric icon={<Crosshair size={15} />} label="Champion select" value={select ? `${select.phase} · ${select.timeLeft}s` : 'Idle'} tone={select ? 'teal' : 'muted'} />
              <Metric icon={<Wand2 size={15} />} label="Runes" value={runes ? runes.pageName : 'Idle'} tone={runes ? 'violet' : 'muted'} />
              <Metric icon={<Gamepad2 size={15} />} label="Game process" value={game?.running ? `PID ${game.pid ?? '?'}` : 'None'} tone={game?.running ? 'coral' : 'muted'} />
              <Metric icon={<Radio size={15} />} label="AFK guard" value={afk ? `${afk.nudges} nudges` : 'Idle'} tone={afk?.enabled ? 'gold' : 'muted'} />
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="pilot-btn pilot-btn-teal" onClick={() => void run({ type: 'accept-ready-check' }, 'accept')} disabled={busy !== null || ready?.state !== 'InProgress'}><CheckCircle2 size={13} />Accept ready</button>
              <button className="pilot-btn" onClick={() => void run({ type: 'close-game' }, 'close')} disabled={busy !== null || !game?.running}><X size={13} />Close game</button>
              <button className="pilot-btn pilot-btn-ghost" onClick={() => void run({ type: 'apply-runes' , championId: localChampionId || selectedPickIds[0] || 0 }, 'runes')} disabled={busy !== null || !(localChampionId || selectedPickIds[0])}><Wand2 size={13} />Apply runes</button>
              <button className="pilot-btn" onClick={() => void run({ type: 'afk-nudge' }, 'afk')} disabled={busy !== null || !game?.running}><Radio size={13} />Nudge now</button>
            </div>
          </section>

          <section className="pilot-card pilot-span-2">
            <div className="flex items-center justify-between"><div className="hud-label">Action stream</div><span className="text-[9px] text-[#778096]">{automation?.recentActions.length ?? 0} events</span></div>
            <div className="mt-2 max-h-[292px] space-y-1.5 overflow-y-auto pr-1">
              {automation?.recentActions.length ? automation.recentActions.slice(0, 12).map((action) => (
                <div key={action.id} className={`pilot-action ${action.ok ? 'is-ok' : 'is-bad'}`}>
                  <span className={`pilot-action-dot ${action.ok ? 'is-ok' : 'is-bad'}`} />
                  <div className="min-w-0 flex-1"><div className="truncate text-[10px] text-white">{action.detail}</div><div className="mt-0.5 flex items-center gap-1.5 text-[8px] text-[#778096]"><span className="uppercase tracking-wider">{action.kind}</span><span>·</span><span>{relativeTime(action.at)}</span></div></div>
                  {action.ok ? <Check size={12} className="text-[#57e2c2]" /> : <AlertTriangle size={12} className="text-[#ff8a8d]" />}
                </div>
              )) : <Empty text="No pilot actions yet. Arm a module or use a manual action." />}
            </div>
            {lastAction ? <div className="mt-2 text-[8px] text-[#778096]">Last: {lastAction.kind} · {relativeTime(lastAction.at)}</div> : null}
          </section>

          <section className="pilot-card pilot-span-2">
            <div className="flex items-center justify-between"><div><div className="hud-label">Champion select</div><div className="mt-1 text-[13px] font-semibold text-white">{select ? `${select.phase} · ${select.timeLeft}s left` : 'Waiting for champion select'}</div></div><Timer size={16} className="text-[#57e2c2]" /></div>
            {select ? (
              <>
                <div className="pilot-progress mt-3"><span style={{ width: `${select.totalTime ? Math.min(100, (select.timeLeft / select.totalTime) * 100) : 0}%` }} /></div>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <SmallStat label="Your cell" value={select.localPlayerCellId} />
                  <SmallStat label="Your action" value={select.actions.filter((action) => action.actorCellId === select.localPlayerCellId && action.isInProgress && !action.completed).map((action) => action.type).join(', ') || 'Waiting'} />
                  <SmallStat label="Bans" value={select.bans.length} />
                  <SmallStat label="Pickable" value={select.pickableChampionIds.length} />
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">{select.myTeam.map((member) => <ChampionChip key={member.cellId} championId={member.championId} position={member.assignedPosition} />)}{select.theirTeam.map((member) => <ChampionChip key={`enemy-${member.cellId}`} championId={member.championId} position={member.assignedPosition} enemy />)}</div>
              </>
            ) : <div className="mt-3 rounded-xl border border-white/[0.06] bg-white/[0.018] p-3 text-[10px] text-[#778096]">The local client reports the draft state here. Auto pick and auto ban act only when your action is in progress.</div>}
          </section>

          <section className="pilot-card pilot-span-2">
            <div className="flex items-center justify-between"><div className="hud-label">Game launch</div><span className="text-[9px] text-[#778096]">{game?.running ? 'Process detected' : 'Not running'}</span></div>
            <div className="mt-2 break-all text-[9px] leading-relaxed text-[#aeb6c8]">{game?.path ?? 'Open League and start a match to see the game process here.'}</div>
            <div className="mt-2 grid grid-cols-3 gap-2"><SmallStat label="PID" value={game?.pid ?? '—'} /><SmallStat label="Game ID" value={game?.gameId ?? '—'} /><SmallStat label="Detected" value={game?.detectedAt ? relativeTime(game.detectedAt) : '—'} /></div>
            <div className="mt-3 flex gap-2"><button className="pilot-btn" onClick={() => void run({ type: 'start-custom' }, 'custom')} disabled={busy !== null || !connected}>Start custom</button><button className="pilot-btn pilot-btn-ghost" onClick={() => setTab('profile')}>Open profile</button></div>
          </section>
        </div>
      ) : null}

      {tab === 'champions' ? (
        <div className="pilot-grid">
          <section className="pilot-card pilot-span-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><div><div className="hud-label">Champion modules</div><div className="mt-1 font-display text-[22px] font-black tracking-[-0.05em] text-white">The switches that drive the draft.</div></div><span className={armed ? 'pilot-chip is-armed' : 'pilot-chip'}>{armed ? 'Master arm on' : 'Master arm off'}</span></div>
            <div className="mt-2 grid gap-2 sm:grid-cols-3"><ToggleRow label="Auto pick" detail="Lock the first available priority pick." checked={Boolean(config?.autoPick)} disabled={!config} onChange={(value) => void update({ autoPick: value })} /><ToggleRow label="Auto ban" detail="Ban from the list when your ban action starts." checked={Boolean(config?.autoBan)} disabled={!config} onChange={(value) => void update({ autoBan: value })} /><ToggleRow label="Auto runes" detail="Apply the champion rune page after lock." checked={Boolean(config?.autoRunes)} disabled={!config} onChange={(value) => void update({ autoRunes: value })} /></div>
          </section>

          <section className="pilot-card pilot-span-4 pilot-spotlight" style={spotlight?.splashUrl ? { backgroundImage: `linear-gradient(90deg, rgba(8,13,27,0.97) 0%, rgba(8,13,27,0.78) 42%, rgba(8,13,27,0.2) 100%), url(${spotlight.splashUrl})` } : undefined}>
            <div className="pilot-spotlight-content">
              <div className="hud-label">Champion spotlight</div>
              <div className="mt-1 flex items-center gap-3"><ChampionImage champion={spotlight} className="pilot-spotlight-img" /><div><div className="font-display text-[30px] font-black leading-none tracking-[-0.055em] text-white">{spotlight?.name ?? 'Select a champion'}</div><div className="mt-1 text-[10px] text-[#c3cad8]">{spotlight?.title ?? 'Pick from the grid below.'}</div></div></div>
              <div className="mt-3 flex flex-wrap gap-1.5">{spotlight?.roles.map((role) => <span key={role} className="pilot-pill is-active">{role}</span>)}{spotlight?.tags.map((tag) => <span key={tag} className="pilot-pill">{tag}</span>)}{spotlight ? <span className="pilot-pill">{spotlight.damageType}</span> : null}</div>
              <div className="mt-4 flex flex-wrap gap-2"><button className="pilot-btn pilot-btn-teal" onClick={() => spotlight && addChampion(spotlight.key, 'pick')} disabled={!config || busy !== null}><Crosshair size={13} />Add to pick</button><button className="pilot-btn" onClick={() => spotlight && addChampion(spotlight.key, 'ban')} disabled={!config || busy !== null}><CircleOff size={13} />Add to ban</button><button className="pilot-btn pilot-btn-ghost" onClick={() => spotlight && setSpotlightChampionId(spotlight.key)} disabled={!spotlight}>Refresh art</button></div>
            </div>
          </section>

          <section className="pilot-card pilot-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><div className="hud-label">Priority lists</div><div className="mt-1 font-display text-[22px] font-black tracking-[-0.05em] text-white">Choose your comfort picks.</div></div>
              <div className="flex gap-1 rounded-xl border border-white/[0.07] bg-black/20 p-1"><button className={`pilot-segment ${championMode === 'pick' ? 'is-active' : ''}`} onClick={() => setChampionMode('pick')}><Crosshair size={12} />Pick</button><button className={`pilot-segment ${championMode === 'ban' ? 'is-active' : ''}`} onClick={() => setChampionMode('ban')}><CircleOff size={12} />Ban</button></div>
            </div>
            <div className="mt-3 grid gap-3 lg:grid-cols-2">
              <PriorityList title="Pick order" detail="First available champion is locked. Fallback is the first pickable champion." ids={selectedPickIds} tone="teal" onRemove={(id) => removeChampion('pick', id)} />
              <PriorityList title="Ban order" detail="Auto ban only uses this list. Empty means auto ban stays idle." ids={selectedBanIds} tone="coral" onRemove={(id) => removeChampion('ban', id)} />
            </div>
          </section>

          <section className="pilot-card pilot-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><div className="hud-label">Champion picker</div><div className="mt-1 text-[13px] font-semibold text-white">Click a champion to add to your {championMode} list.</div></div>
              <span className="pilot-chip">{filteredChampions.length} shown · {championOptions.length} total · {ownedChampionIds.size} owned</span>
            </div>
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-white/[0.08] bg-black/20 px-3 py-2"><Search size={14} className="text-[#778096]" /><input value={championSearch} onChange={(event) => setChampionSearch(event.target.value)} placeholder="Search champions" className="w-full bg-transparent text-[11px] text-white outline-none placeholder:text-[#596176]" /></div>
            <div className="pilot-champion-grid mt-3">
              {filteredChampions.map((champion) => {
                const selected = championMode === 'pick' ? selectedPickIds.includes(champion.key) : selectedBanIds.includes(champion.key)
                const owned = ownedChampionIds.has(champion.key)
                return <button key={champion.key} className={`pilot-champion ${selected ? 'is-selected' : ''} ${championMode === 'ban' ? 'is-ban' : ''} ${owned ? 'is-owned' : ''}`} onClick={() => { setSpotlightChampionId(champion.key); addChampion(champion.key) }} title={`${champion.name} — ${champion.title}${owned ? ' · owned' : ' · not owned'}`}><ChampionImage champion={champion} />{selected ? <span className="pilot-champion-check"><Check size={10} /></span> : null}{owned ? <span className="pilot-champion-owned" /> : null}<span className="pilot-champion-name">{champion.name}</span></button>
              })}
            </div>
            {!filteredChampions.length ? <Empty text="No champions match that search." /> : null}
          </section>

          <section className="pilot-card pilot-span-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3"><div className="pilot-rune-icon"><Wand2 size={19} /></div><div><div className="hud-label">Rune sync</div><div className="mt-1 font-display text-[18px] font-black tracking-[-0.04em] text-white">{runes ? runes.pageName : 'Waiting for a champion lock'}</div><div className="mt-0.5 text-[9px] text-[#778096]">{runes ? `Applied ${relativeTime(runes.appliedAt)} · ${championFor(runes.championId)?.name ?? runes.championId}` : 'Auto runes reads the client’s own recommended page for the locked champion.'}</div></div></div>
              <div className="flex items-center gap-2"><button className="pilot-btn pilot-btn-teal" onClick={applyRunes} disabled={busy !== null || !(localChampionId || selectedPickIds[0])}><Wand2 size={13} />Apply now</button><Switch checked={Boolean(config?.autoRunes)} disabled={!config || busy === 'config'} onCheckedChange={(value) => void update({ autoRunes: value })} /></div>
            </div>
          </section>
        </div>
      ) : null}

      {tab === 'queue' ? (
        <div className="pilot-grid">
          <section className="pilot-card pilot-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2"><div><div className="hud-label">Play mode</div><div className="mt-1 font-display text-[22px] font-black tracking-[-0.05em] text-white">Pick your lane, then press play.</div></div><span className="pilot-chip">{activeMode?.title ?? 'Custom'}</span></div>
            <div className="mt-3 grid grid-cols-2 gap-2 xl:grid-cols-4">
              {MODES.map((mode) => { const Icon = mode.icon; const selected = Boolean(activeMode?.id === mode.id); return <button key={mode.id} className={`pilot-mode ${selected ? 'is-selected' : ''} tone-${mode.tone}`} onClick={() => void update({ queueId: mode.queues[0] })}><div className="pilot-mode-icon"><Icon size={18} /></div><div className="mt-2 text-left"><div className="text-[12px] font-bold text-white">{mode.title}</div><div className="mt-0.5 text-[8px] leading-relaxed text-[#8b94ab]">{mode.subtitle}</div></div>{selected ? <span className="pilot-mode-check"><Check size={11} /></span> : null}</button> })}
            </div>
            {activeMode ? <div className="mt-3 flex flex-wrap gap-1.5">{activeMode.queues.map((id) => <button key={id} className={`pilot-pill ${queueId === id ? 'is-active' : ''}`} onClick={() => void update({ queueId: id })}>{queueShort(id)}</button>)}</div> : null}
          </section>

          <section className="pilot-card pilot-span-2">
            <div className="flex items-center justify-between"><div><div className="hud-label">Queue control</div><div className="mt-1 text-[13px] font-semibold text-white">{queueName(queueId)}</div></div><div className="flex items-center gap-2"><span className="text-[9px] text-[#778096]">Auto queue</span><Switch checked={Boolean(config?.autoQueue)} disabled={!config || busy === 'config'} onCheckedChange={(value) => void update({ autoQueue: value })} /></div></div>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row"><button className="pilot-btn pilot-btn-primary flex-1" onClick={() => void run({ type: 'queue', queueId }, 'queue')} disabled={busy !== null || !connected || queueId <= 0}><Play size={14} />Play now</button><button className="pilot-btn flex-1" onClick={() => void run({ type: 'leave-lobby' }, 'leave')} disabled={busy !== null || !connected}>Leave lobby</button><button className="pilot-btn pilot-btn-ghost flex-1" onClick={() => void run({ type: 'start-custom' }, 'custom')} disabled={busy !== null || !connected}>Start custom</button></div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4"><SmallStat label="Current queue" value={automation?.lobby ? queueShort(automation.lobby.queueId) : queueShort(queueId)} /><SmallStat label="Lobby members" value={automation?.lobby?.members ?? 0} /><SmallStat label="Searching" value={automation?.lobby?.inQueue ? 'Yes' : 'No'} /><SmallStat label="Party size" value={automation?.lobby?.members ?? 0} /></div>
            <p className="mt-3 text-[9px] leading-relaxed text-[#778096]">Auto queue starts only when no lobby exists or the current lobby matches this queue. Custom lobbies are never deleted automatically.</p>
          </section>

          <section className="pilot-card pilot-span-2">
            <div className="flex items-center justify-between"><div className="hud-label">Full queue list</div><span className="text-[9px] text-[#778096]">Availability depends on region and account</span></div>
            <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3 xl:grid-cols-4">{QUEUES.map((queue) => <button key={queue.id} className={`pilot-queue-row ${queueId === queue.id ? 'is-active' : ''}`} onClick={() => void update({ queueId: queue.id })}><span className="truncate text-[10px] text-white">{queue.label}</span><span className="hud-value text-[8px] text-[#778096]">{queue.id}</span></button>)}</div>
          </section>
        </div>
      ) : null}

      {tab === 'advanced' ? (
        <div className="pilot-grid">
          <section className="pilot-card pilot-span-2">
            <div className="flex items-center justify-between"><div><div className="hud-label">Timing</div><div className="mt-1 text-[13px] font-semibold text-white">Keep actions deliberate.</div></div><Clock size={16} className="text-[#57e2c2]" /></div>
            <div className="mt-3 grid gap-2 sm:grid-cols-3"><NumberField label="Accept delay" value={config?.acceptDelayMs ?? 0} suffix="ms" onChange={(value) => void update({ acceptDelayMs: value })} /><NumberField label="Action delay" value={config?.actionDelayMs ?? 0} suffix="ms" onChange={(value) => void update({ actionDelayMs: value })} /><NumberField label="Exit delay" value={config?.exitDelayMs ?? 0} suffix="ms" onChange={(value) => void update({ exitDelayMs: value })} /></div>
          </section>

          <section className="pilot-card pilot-span-2">
            <div className="flex items-center justify-between"><div><div className="hud-label">AFK guard</div><div className="mt-1 text-[13px] font-semibold text-white">{afk?.enabled ? 'Guarding the in-progress game' : 'Idle until a game is running'}</div></div><Radio size={16} className="text-[#ffd979]" /></div>
            <ToggleRow label="AFK guard" detail="Move the cursor and attempt a right-click in the game on an interval." checked={Boolean(config?.afkGuard)} disabled={!config} onChange={(value) => void update({ afkGuard: value })} />
            <div className="mt-2 grid gap-2 sm:grid-cols-3"><NumberField label="Interval" value={config?.afkIntervalMs ?? 20000} suffix="ms" onChange={(value) => void update({ afkIntervalMs: value })} /><NumberField label="Click X" value={config?.afkClickX ?? 960} suffix="px" onChange={(value) => void update({ afkClickX: value })} /><NumberField label="Click Y" value={config?.afkClickY ?? 600} suffix="px" onChange={(value) => void update({ afkClickY: value })} /></div>
            <div className="mt-3 flex flex-wrap gap-2"><button className="pilot-btn" onClick={() => void run({ type: 'afk-nudge' }, 'afk')} disabled={busy !== null || !game?.running}><Radio size={13} />Nudge now</button><span className="pilot-chip">{afk?.accessibility === false ? 'Accessibility off: cursor moves, click may be ignored' : afk?.accessibility ? 'Accessibility granted' : 'macOS input'}</span></div>
            <p className="mt-2 text-[9px] leading-relaxed text-[#778096]">macOS and Windows. On macOS, cursor warping works without extra permission; the right-click requires RiftPilot (or Terminal in dev) to be enabled in System Settings → Privacy & Security → Accessibility. On Windows, user32 input runs as your signed-in user. Keep the game window frontmost.</p>
          </section>

          <section className="pilot-card pilot-span-2">
            <div className="flex items-center justify-between"><div className="hud-label">Exit rules</div><span className="text-[9px] text-[#778096]">{config?.autoExit ? 'Armed' : 'Paused'}</span></div>
            <ToggleRow label="Auto exit" detail="Close the game process after a post-game result." checked={Boolean(config?.autoExit)} disabled={!config} onChange={(value) => void update({ autoExit: value })} />
            <ToggleRow label="Close on win" detail="When the match result is a victory." checked={Boolean(config?.exitOnWin)} disabled={!config || !config.autoExit} onChange={(value) => void update({ exitOnWin: value })} />
            <ToggleRow label="Close on loss" detail="When the match result is a defeat." checked={Boolean(config?.exitOnLoss)} disabled={!config || !config.autoExit} onChange={(value) => void update({ exitOnLoss: value })} />
          </section>

          <section className="pilot-card pilot-span-2">
            <div className="flex items-center justify-between"><div className="hud-label">Module matrix</div><ShieldCheck size={14} className="text-[#57e2c2]" /></div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <ToggleRow label="Auto accept" detail="Ready check after the configured delay." checked={Boolean(config?.autoAccept)} disabled={!config} onChange={(value) => void update({ autoAccept: value })} />
              <ToggleRow label="Auto pick" detail="Priority list, then first available." checked={Boolean(config?.autoPick)} disabled={!config} onChange={(value) => void update({ autoPick: value })} />
              <ToggleRow label="Auto ban" detail="Block list only; empty means idle." checked={Boolean(config?.autoBan)} disabled={!config} onChange={(value) => void update({ autoBan: value })} />
              <ToggleRow label="Auto runes" detail="Client recommendation for the locked champion." checked={Boolean(config?.autoRunes)} disabled={!config} onChange={(value) => void update({ autoRunes: value })} />
            </div>
          </section>

          <section className="pilot-card pilot-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2"><div><div className="hud-label">Per-champion rune overrides</div><div className="mt-1 text-[13px] font-semibold text-white">Advanced page data by champion ID.</div></div><button className="pilot-btn pilot-btn-teal" onClick={saveRuneOverrides} disabled={busy !== null || !config}>Save overrides</button></div>
            <p className="mt-2 text-[9px] leading-relaxed text-[#778096]">JSON object keyed by champion ID. Each value needs `primaryStyleId`, `subStyleId`, and exactly nine `selectedPerkIds`. These override the role preset and are created as a `RiftPilot - ... - custom` page.</p>
            <textarea className="pilot-rune-json mt-2" rows={7} value={runeOverridesDraft} onChange={(event) => setRuneOverridesDraft(event.target.value)} spellCheck={false} placeholder='{
  "1": { "primaryStyleId": 8200, "subStyleId": 8300, "selectedPerkIds": [8229,8226,8210,8237,8304,8347,5008,5008,5011] }
}' />
          </section>

          <section className="pilot-card pilot-span-2">
            <details className="pilot-details"><summary className="flex cursor-pointer list-none items-center justify-between gap-2"><span><span className="hud-label">LCU endpoint map</span><span className="mt-1 block text-[10px] text-[#8b94ab]">The local calls the pilot uses, and why.</span></span><ArrowRight size={14} className="text-[#57e2c2]" /></summary><div className="mt-3 grid gap-1.5 text-[9px] text-[#aeb6c8]">{ENDPOINTS.map(([method, path, note]) => <div key={`${method}-${path}`} className="flex flex-wrap items-center gap-2 rounded-lg border border-white/[0.05] bg-black/20 px-2 py-1.5"><span className={`pilot-method method-${method.toLowerCase()}`}>{method}</span><code className="hud-value text-[8px] text-[#dce1ec]">{path}</code><span className="text-[8px] text-[#778096]">{note}</span></div>)}</div></details>
          </section>

          <section className="pilot-card pilot-span-2">
            <div className="flex items-start gap-2"><ShieldCheck size={15} className="mt-0.5 text-[#57e2c2]" /><div><div className="hud-label">Boundary</div><p className="mt-1 text-[10px] leading-relaxed text-[#8b94ab]">The LCU token stays in the Electron main process and is sent only to <span className="hud-value">127.0.0.1</span>. The renderer receives normalized state and action results. Riot does not support this API; endpoints can change and automation can affect your account.</p></div></div>
            <div className="mt-3 flex gap-2"><button className="pilot-btn pilot-btn-ghost" onClick={() => setTab('profile')}>Open profile</button><button className="pilot-btn pilot-btn-ghost" onClick={() => setTab('flow')}>Back to flow</button></div>
          </section>
        </div>
      ) : null}

      {tab === 'profile' ? (
        <div className="pilot-grid">
          <section className="pilot-card pilot-span-2">
            <div className="flex items-center justify-between"><div><div className="hud-label">Summoner</div><div className="mt-1 font-display text-[22px] font-black tracking-[-0.05em] text-white">{snapshot?.summoner ? `${snapshot.summoner.gameName}${snapshot.summoner.tagLine ? `#${snapshot.summoner.tagLine}` : ''}` : 'Waiting for LCU'}</div></div><Users size={17} className="text-[#57e2c2]" /></div>
            {snapshot?.summoner ? (
              <>
                <div className="mt-3 flex items-center gap-3"><div className="pilot-avatar">{snapshot.summoner.gameName.slice(0, 1)}</div><div><div className="text-[11px] font-semibold text-white">Level {snapshot.summoner.level}</div><div className="mt-0.5 text-[9px] text-[#778096]">{snapshot.summoner.region} · {snapshot.ownedChampions} champions owned</div></div></div>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4"><SmallStat label="Level" value={snapshot.summoner.level} /><SmallStat label="Riot Points" value={snapshot.currencies.rp ?? '—'} /><SmallStat label="Blue Essence" value={snapshot.currencies.blueEssence ?? '—'} /><SmallStat label="Mastery" value={snapshot.mastery.length} /></div>
              </>
            ) : <Empty text="Open the League client to load your summoner." />}
          </section>

          <section className="pilot-card pilot-span-2">
            <div className="flex items-center justify-between"><div><div className="hud-label">Ranked</div><div className="mt-1 font-display text-[22px] font-black tracking-[-0.05em] text-white">{snapshot?.rank ? `${snapshot.rank.tier} ${snapshot.rank.division}` : 'Unranked'}</div></div><Trophy size={17} className="text-[#ffd979]" /></div>
            {snapshot?.rank ? <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4"><SmallStat label="Queue" value={snapshot.rank.queue} /><SmallStat label="LP" value={snapshot.rank.leaguePoints} /><SmallStat label="Wins" value={snapshot.rank.wins} /><SmallStat label="Losses" value={snapshot.rank.losses} /></div> : <div className="mt-3 rounded-xl border border-dashed border-white/[0.08] p-3 text-[10px] text-[#778096]">Ranked data appears here after the client reports a ranked entry.</div>}
          </section>

          <section className="pilot-card pilot-span-4">
            <div className="flex items-center justify-between"><div><div className="hud-label">Recent matches</div><div className="mt-1 text-[13px] font-semibold text-white">Latest games from the local client.</div></div><span className="pilot-chip">{snapshot?.matches.length ?? 0} matches</span></div>
            <div className="mt-3 space-y-1.5">
              {snapshot?.matches.length ? snapshot.matches.slice(0, 8).map((match) => {
                const champion = championFor(match.championId)
                return <div key={match.gameId} className="pilot-match-row"><ChampionImage champion={champion} className="pilot-match-img" /><div className="min-w-0 flex-1"><div className="truncate text-[10px] font-semibold text-white">{champion?.name ?? `Champion ${match.championId}`}</div><div className="mt-0.5 text-[8px] text-[#778096]">{queueName(match.queueId)} · {Math.floor(match.durationSeconds / 60)}m</div></div><div className="text-right"><div className={`text-[9px] font-bold ${match.win ? 'text-[#57e2c2]' : 'text-[#ff8a8d]'}`}>{match.win ? 'WIN' : 'LOSS'}</div><div className="mt-0.5 hud-value text-[8px] text-[#aeb6c8]">{match.kills}/{match.deaths}/{match.assists}</div></div></div>
              }) : <Empty text="No recent matches reported yet." />}
            </div>
          </section>

          <section className="pilot-card pilot-span-2">
            <div className="flex items-center justify-between"><div><div className="hud-label">Friends</div><div className="mt-1 text-[13px] font-semibold text-white">Who is on the client.</div></div><span className="pilot-chip">{snapshot?.friends.length ?? 0} online</span></div>
            <div className="mt-2 space-y-1.5">{snapshot?.friends.length ? snapshot.friends.slice(0, 6).map((friend) => <div key={`${friend.name}${friend.tag}`} className="pilot-friend-row"><span className={`pilot-presence ${friend.availability === 'online' || friend.availability === 'dnd' || friend.availability === 'idle' ? 'is-online' : ''}`} /><div className="min-w-0 flex-1"><div className="truncate text-[10px] text-white">{friend.name}{friend.tag ? `#${friend.tag}` : ''}</div><div className="text-[8px] text-[#778096]">{friend.gameStatus}</div></div>{friend.championId ? <ChampionImage champion={championFor(friend.championId)} className="pilot-friend-img" /> : null}</div>) : <Empty text="No friends reported by the client." />}</div>
          </section>

          <section className="pilot-card pilot-span-2">
            <div className="flex items-center justify-between"><div><div className="hud-label">Top mastery</div><div className="mt-1 text-[13px] font-semibold text-white">Closest champions.</div></div><Wand2 size={15} className="text-[#c9b2ff]" /></div>
            <div className="mt-2 space-y-1.5">{snapshot?.mastery.length ? snapshot.mastery.slice(0, 6).map((entry) => { const champion = championFor(entry.championId); return <div key={entry.championId} className="pilot-mastery-row"><ChampionImage champion={champion} className="pilot-mastery-img" /><div className="min-w-0 flex-1"><div className="truncate text-[10px] text-white">{champion?.name ?? `Champion ${entry.championId}`}</div><div className="text-[8px] text-[#778096]">{entry.points.toLocaleString()} points · {entry.highestGrade}</div></div><span className="pilot-chip">M{entry.level}</span></div> }) : <Empty text="No mastery data yet." />}</div>
          </section>
        </div>
      ) : null}
    </div>
  )
}

const ENDPOINTS: Array<[string, string, string]> = [
  ['GET', '/lol-gameflow/v1/gameflow-phase', 'Current client phase'],
  ['GET', '/lol-matchmaking/v1/ready-check', 'Ready check state'],
  ['POST', '/lol-matchmaking/v1/ready-check/accept', 'Auto accept'],
  ['GET', '/lol-champ-select/v1/session', 'Draft state and actions'],
  ['PATCH', '/lol-champ-select/v1/session/actions/{id}', 'Hover or lock pick/ban'],
  ['GET', '/lol-champ-select/v1/pickable-champion-ids', 'Available champions'],
  ['GET', '/lol-perks/v1/pages', 'Recommended rune pages'],
  ['PUT', '/lol-perks/v1/currentpage', 'Select a rune page'],
  ['GET', '/lol-lobby/v2/lobby', 'Lobby and queue state'],
  ['POST', '/lol-lobby/v2/lobby', 'Create a queue lobby'],
  ['POST', '/lol-lobby/v2/lobby/matchmaking/search', 'Start search'],
  ['DELETE', '/lol-lobby/v2/lobby', 'Leave lobby'],
  ['GET', '/lol-match-history/v1/products/lol/{puuid}/matches', 'Read match result'],
]

function ChampionImage({ champion, className = '' }: { champion: ReturnType<typeof championFor>; className?: string }) {
  const [broken, setBroken] = useState(false)
  if (!champion || broken) return <span className={`pilot-champion-fallback ${className}`}>{champion?.name?.slice(0, 1) ?? '?'}</span>
  return <img src={champion.squareUrl} alt={champion.name} loading="lazy" className={className} onError={() => setBroken(true)} />
}

function Pill({ active, icon, children }: { active: boolean; icon: ReactNode; children: ReactNode }) {
  return <span className={`pilot-pill ${active ? 'is-active' : ''}`}>{icon}{children}</span>
}

function Metric({ icon, label, value, tone }: { icon: ReactNode; label: string; value: string; tone: 'teal' | 'gold' | 'violet' | 'coral' | 'muted' }) {
  return <div className={`pilot-metric tone-${tone}`}><div className="pilot-metric-icon">{icon}</div><div className="min-w-0"><div className="hud-label truncate">{label}</div><div className="mt-1 truncate text-[10px] font-semibold text-white">{value}</div></div></div>
}

function SmallStat({ label, value }: { label: string; value: string | number }) {
  return <div className="pilot-small-stat"><div className="hud-label truncate">{label}</div><div className="mt-1 truncate text-[10px] text-white">{value}</div></div>
}

function PhaseRail({ phase }: { phase: string }) {
  const current = phaseIndex(phase)
  return <div className="pilot-phase-rail mt-3">{PHASES.map((item, index) => <div key={item} className={`pilot-phase ${index <= current ? 'is-done' : ''} ${index === current ? 'is-current' : ''}`}><span className="pilot-phase-dot" /><span className="pilot-phase-label">{item === 'ReadyCheck' ? 'Ready' : item === 'ChampSelect' ? 'Draft' : item === 'InProgress' ? 'Game' : item === 'EndOfGame' ? 'End' : item}</span></div>)}</div>
}

function PriorityList({ title, detail, ids, tone, onRemove }: { title: string; detail: string; ids: number[]; tone: 'teal' | 'coral'; onRemove: (id: number) => void }) {
  return <div className={`pilot-priority tone-${tone}`}><div className="flex items-center justify-between"><div><div className="text-[11px] font-bold text-white">{title}</div><div className="mt-0.5 text-[8px] leading-relaxed text-[#778096]">{detail}</div></div><span className="pilot-chip">{ids.length}/10</span></div><div className="mt-2 space-y-1.5">{ids.length ? ids.map((id, index) => { const champion = championFor(id); return <div key={id} className="pilot-priority-row"><span className="pilot-order">{index + 1}</span><ChampionImage champion={champion} className="h-7 w-7 border border-white/10 object-cover" /><span className="min-w-0 flex-1 truncate text-[10px] text-white">{champion?.name ?? `Champion ${id}`}</span><button className="pilot-remove" onClick={() => onRemove(id)} aria-label={`Remove ${champion?.name ?? id}`}><X size={12} /></button></div> }) : <div className="rounded-lg border border-dashed border-white/[0.08] p-3 text-center text-[9px] text-[#778096]">No champions selected yet.</div>}</div></div>
}

function ChampionChip({ championId, position, enemy }: { championId: number; position: string; enemy?: boolean }) {
  const champion = championFor(championId)
  return <span className={`pilot-champion-chip ${enemy ? 'is-enemy' : ''}`}><ChampionImage champion={champion} className="pilot-chip-img" /><span>{champion?.name ?? position ?? 'Empty'}</span></span>
}

function Empty({ text }: { text: string }) {
  return <div className="pilot-empty"><Target size={15} /><span>{text}</span></div>
}

function ToggleRow({ label, detail, checked, disabled, onChange }: { label: string; detail: string; checked: boolean; disabled?: boolean; onChange: (value: boolean) => void }) {
  return <div className="pilot-switch-row"><div className="min-w-0"><div className="text-[10px] font-semibold text-white">{label}</div><div className="mt-0.5 text-[8px] leading-relaxed text-[#778096]">{detail}</div></div><Switch checked={checked} disabled={disabled} onCheckedChange={onChange} /></div>
}

function NumberField({ label, value, suffix, onChange }: { label: string; value: number; suffix: string; onChange: (value: number) => void }) {
  return <label className="pilot-number"><span className="hud-label">{label}</span><span className="flex items-center gap-1"><input type="number" min={0} max={60000} step={50} value={value} onChange={(event) => onChange(Number(event.target.value))} /><span className="text-[8px] text-[#778096]">{suffix}</span></span></label>
}
