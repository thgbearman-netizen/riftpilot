import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Check, Clipboard, Crosshair, Info, LockKeyhole, RefreshCw, ShieldAlert, ShieldCheck, Sparkles, Swords, Users, Wand2, X } from 'lucide-react'
import type { Champion, Role } from '@shared/types'
import { championById, champions, championsForRole } from '@shared/champions'
import { recommendBans, recommendChampions } from '@shared/recommendations'
import { useActiveAccount } from '../store/app-store'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { Badge } from '../components/ui/Badge'
import { Select } from '../components/ui/Input'
import { ChampionSquare, TeamChampion } from '../components/rift/ChampionArt'
import { NoRiotIdentity } from '../components/rift/NoRiotIdentity'
import { useChampionInsights } from '../hooks/use-champion-insights'
import { cn, roleLabel } from '../lib/utils'

const ROLE_ORDER: Role[] = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']

export function ChampionSelectPage() {
  const navigate = useNavigate()
  const active = useActiveAccount()
  const [role, setRole] = useState<Role>((active?.preferredRoles[0] as Role | undefined) ?? 'MID')
  const [selectedChampionId, setSelectedChampionId] = useState<string | null>(null)
  const [allyPicks, setAllyPicks] = useState<Partial<Record<Role, string>>>({})
  const [enemyPicks, setEnemyPicks] = useState<Partial<Record<Role, string>>>({})

  const { data: performances, isLoading: loadingPerformance } = useQuery({
    queryKey: ['champion-performance', active?.id],
    queryFn: () => window.riftpilot.riot.championPerformance(active!.id),
    enabled: Boolean(active),
  })

  const enemyChampionIds = useMemo(() => Object.values(enemyPicks).filter((value): value is string => Boolean(value)), [enemyPicks])
  const allyChampionIds = useMemo(
    () => ROLE_ORDER.filter((entry) => entry !== role).map((entry) => allyPicks[entry]).filter((value): value is string => Boolean(value)),
    [allyPicks, role],
  )

  const recommendations = useMemo(
    () => recommendChampions({ role, performances: performances ?? [], allyChampionIds, enemyChampionIds, limit: 6 }),
    [role, performances, allyChampionIds, enemyChampionIds],
  )

  const selectedChampion = championById.get(selectedChampionId ?? '') ?? null
  const { data: insights } = useChampionInsights(active?.id, selectedChampion?.id)
  const bans = useMemo(() => recommendBans(enemyChampionIds, 4), [enemyChampionIds])
  const rolePool = useMemo(() => championsForRole(role), [role])

  if (!active) return <NoRiotIdentity title="Link a Riot identity to use draft suggestions" />

  const choose = (champion: Champion) => {
    setSelectedChampionId(champion.id)
  }

  const setSlot = (side: 'ally' | 'enemy', slotRole: Role, championId: string) => {
    if (side === 'ally') {
      setAllyPicks((current) => ({ ...current, [slotRole]: championId || undefined }))
      if (slotRole === role) setSelectedChampionId(championId || null)
    } else {
      setEnemyPicks((current) => ({ ...current, [slotRole]: championId || undefined }))
    }
  }

  const copySummary = async () => {
    const lines = [
      `RiftPilot draft preview — ${roleLabel(role)}`,
      `Player pick: ${selectedChampion?.name ?? 'not staged'}`,
      `Allies: ${ROLE_ORDER.filter((entry) => entry !== role).map((entry) => `${roleLabel(entry)} ${allyPicks[entry] ? championById.get(allyPicks[entry]!)?.name : '—'}`).join(', ')}`,
      `Enemies: ${ROLE_ORDER.map((entry) => `${roleLabel(entry)} ${enemyPicks[entry] ? championById.get(enemyPicks[entry]!)?.name : '—'}`).join(', ')}`,
      `Recommendations: ${recommendations.slice(0, 3).map((item) => `${item.champion.name} (${item.score})`).join(', ')}`,
      'This is a manual draft preview. No ban, pick, or loadout was sent to Riot.',
    ]
    await window.riftpilot.clipboard.writeText(lines.join('\n'))
  }

  return (
    <div className="space-y-5">
      <div className="relative overflow-hidden rounded-3xl border-2 border-white/[0.08] bg-[#11182a]">
        <div className="absolute inset-y-0 right-0 w-[42%] opacity-70">
          {selectedChampion ? <div className="champion-wash h-full w-full" style={{ ['--champ-accent' as string]: selectedChampion.accent, ['--champ-secondary' as string]: selectedChampion.secondary }} /> : null}
          <div className="absolute inset-0 bg-gradient-to-r from-[#11182a] via-[#11182a]/70 to-transparent" />
        </div>
        <div className="absolute inset-0 bg-gradient-to-r from-[#11182a] via-[#11182a]/85 to-transparent" />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-5 p-6">
          <div>
            <div className="flex items-center gap-2">
              <Badge tone="violet">Manual draft room</Badge>
              <Badge tone="outline">{roleLabel(role)}</Badge>
              {!active.verified ? <Badge tone="outline">Public Riot ID</Badge> : null}
            </div>
            <h1 className="mt-3 font-display text-3xl font-black tracking-[-0.055em] text-white">
              Draft with <span className="text-[#ff7b7e]">your own picks.</span>
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#a8adc2]">
              Enter the picks you know. RiftPilot scores options from your cached matches and shows the reason.
              It never claims a hidden enemy pick or sends gameplay actions.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Select value={role} onChange={(event) => { setRole(event.target.value as Role); setSelectedChampionId(null) }} className="h-9 w-32 text-xs">
                {ROLE_ORDER.map((item) => <option key={item} value={item}>{roleLabel(item)}</option>)}
              </Select>
              <div className="flex items-center gap-1.5 text-[9px] text-[#858da4]"><LockKeyhole size={11} /> Player-controlled</div>
              <button onClick={() => void copySummary()} className="flex items-center gap-1.5 text-[10px] font-semibold text-[#ff8a8d] hover:text-[#ffb1a8]"><Clipboard size={12} /> Copy draft summary</button>
            </div>
          </div>
          <div className="flex flex-col items-end gap-2">
            <div className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-black/25 px-3 py-2 text-[10px] text-[#9ba3b8]">
              <Sparkles size={12} className="text-[#ffc94a]" /> {performances?.length ?? 0} champions with match data
            </div>
            <Button variant="secondary" size="sm" onClick={() => navigate('/champions')}><Swords size={13} /> Champion pool</Button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-[1.35fr_0.65fr] gap-5 max-xl:grid-cols-1">
        <Card>
          <CardHeader className="items-center border-b border-white/[0.06] py-4">
            <div><CardTitle>Manual draft board</CardTitle><p className="mt-1 text-[11px] text-[#858da4]">Pick known champions. Empty slots stay empty.</p></div>
            <Button variant="ghost" size="sm" onClick={() => { setAllyPicks({}); setEnemyPicks({}); setSelectedChampionId(null) }}><RefreshCw size={12} /> Clear</Button>
          </CardHeader>
          <CardContent className="p-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="mb-2 flex items-center justify-between"><span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#57e2c2]"><ShieldCheck size={12} /> Your team</span><span className="text-[9px] text-[#68718a]">User supplied</span></div>
                <div className="space-y-1.5">
                  {ROLE_ORDER.map((slotRole) => <DraftSlot key={slotRole} slotRole={slotRole} side="ally" value={slotRole === role ? selectedChampionId ?? '' : allyPicks[slotRole] ?? ''} options={championsForRole(slotRole)} onChange={(value) => setSlot('ally', slotRole, value)} isPlayer={slotRole === role} />)}
                </div>
              </div>
              <div>
                <div className="mb-2 flex items-center justify-between"><span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#ff7b7e]"><Crosshair size={12} /> Enemy team</span><span className="text-[9px] text-[#68718a]">User supplied</span></div>
                <div className="space-y-1.5">
                  {ROLE_ORDER.map((slotRole) => <DraftSlot key={slotRole} slotRole={slotRole} side="enemy" value={enemyPicks[slotRole] ?? ''} options={championsForRole(slotRole)} onChange={(value) => setSlot('enemy', slotRole, value)} />)}
                </div>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2.5">
              <div className="flex items-center gap-2 text-[10px] text-[#858da4]"><Info size={12} className="text-[#ff8a8d]" /> Suggestions use your picks and cached matches.</div>
              <span className="text-[9px] font-semibold text-[#ff8a8d]">{selectedChampion?.name ?? 'No champion staged'}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b border-white/[0.06]">
            <div><CardTitle>Best available</CardTitle><p className="mt-1 text-[11px] text-[#858da4]">Role fit and match data.</p></div>
            <Badge tone="violet">Explainable</Badge>
          </CardHeader>
          <CardContent className="space-y-2 pt-3">
            {recommendations.map((recommendation, index) => (
              <button
                key={recommendation.champion.id}
                onClick={() => choose(recommendation.champion)}
                className={cn('group w-full rounded-xl border p-2.5 text-left transition', selectedChampionId === recommendation.champion.id ? 'border-[#ff5a5f]/35 bg-[#ff5a5f]/[0.07]' : 'border-white/[0.06] bg-white/[0.02] hover:border-white/15 hover:bg-white/[0.04]')}
              >
                <div className="flex items-center gap-3">
                  <div className="relative">
                    <ChampionSquare champion={recommendation.champion} className="h-11 w-11" />
                    {index === 0 ? <span className="absolute -left-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#ff5a5f] text-[8px] font-black text-white">1</span> : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2"><span className="text-xs font-bold text-white">{recommendation.champion.name}</span><span className="text-[8px] uppercase tracking-wider text-[#7d869d]">{recommendation.confidence}</span></div>
                    <div className="mt-0.5 flex items-center gap-2 text-[9px] text-[#858da4]"><span>{recommendation.personalWinRate !== null ? `${recommendation.personalWinRate}% WR` : 'No personal WR'}</span><span className="h-0.5 w-0.5 rounded-full bg-[#626b82]" /><span>Mastery {recommendation.masteryLevel || '—'}</span></div>
                  </div>
                  <div className="flex h-10 w-10 flex-col items-center justify-center rounded-xl border border-[#ffc94a]/20 bg-[#ffc94a]/10"><span className="font-display text-sm font-black text-[#ffd979]">{recommendation.score}</span><span className="text-[7px] uppercase tracking-wider text-[#7d869d]">score</span></div>
                </div>
                <div className="mt-2 space-y-1 border-t border-white/[0.05] pt-2">
                  {recommendation.reasons.slice(0, 2).map((reason) => <div key={reason} className="flex items-start gap-1.5 text-[9px] leading-relaxed text-[#858da4]"><Check size={9} className="mt-0.5 shrink-0 text-[#57e2c2]/80" /> {reason}</div>)}
                  {recommendation.caution ? <div className="flex items-start gap-1.5 text-[9px] leading-relaxed text-[#ffc94a]/80"><ShieldAlert size={9} className="mt-0.5 shrink-0" /> {recommendation.caution}</div> : null}
                </div>
              </button>
            ))}
            {!recommendations.length ? <div className="rounded-xl border border-dashed border-white/10 p-5 text-center text-[10px] text-[#7d869d]">No champion data yet. Sync a Riot account to get suggestions.</div> : null}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-3 gap-5 max-lg:grid-cols-1">
        <Card>
          <CardHeader><CardTitle>Ban pressure</CardTitle><ShieldAlert size={16} className="text-[#ff7b7e]" /></CardHeader>
          <CardContent className="space-y-2 pt-3">
            {bans.map((ban) => (
              <div key={ban.champion.id} className="flex items-center gap-2.5 rounded-xl border border-white/[0.05] bg-white/[0.018] p-2">
                <ChampionSquare champion={ban.champion} className="h-8 w-8" />
                <div className="min-w-0 flex-1"><div className="text-[11px] font-semibold text-white">{ban.champion.name}</div><div className="line-clamp-1 text-[9px] text-[#7d869d]">{ban.reason}</div></div>
                <span className="font-mono text-[10px] text-[#ff9d9f]">{ban.score}</span>
              </div>
            ))}
            <p className="pt-1 text-[9px] leading-relaxed text-[#7d869d]">Use these as discussion points. RiftPilot never executes a ban.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Loadout preview</CardTitle><Wand2 size={16} className="text-[#ff8a8d]" /></CardHeader>
          {insights && insights.games > 0 && selectedChampion ? (
            <CardContent className="space-y-3 pt-3">
              <div className="flex items-center justify-between"><span className="text-[10px] font-semibold text-[#9ba3b8]">{insights.runePages[0]?.primaryTree} / {insights.runePages[0]?.secondaryTree}</span><Badge tone="outline">Your games</Badge></div>
              <div className="space-y-1">{(insights.runePages[0]?.primarySelections ?? []).slice(0, 4).map((rune) => <div key={rune} className="flex items-center gap-2 text-[10px] text-[#858da4]"><span className="h-1.5 w-1.5 rounded-full bg-[#ff5a5f]" /> {rune}</div>)}</div>
              <div className="border-t border-white/[0.05] pt-2"><div className="flex items-center justify-between text-[9px] uppercase tracking-wider text-[#7d869d]"><span>Recent final build</span><span>{insights.builds[0]?.winRate ?? 0}% WR</span></div><div className="mt-1.5 flex flex-wrap gap-1.5">{(insights.builds[0]?.items ?? []).map((item) => <span key={`${item.id}-${item.name}`} title={item.name} className="flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.07] bg-white/[0.03]">{item.iconUrl ? <img src={item.iconUrl} alt={item.name} className="h-5 w-5 rounded" loading="lazy" /> : <span className="text-[7px] text-[#7d869d]">{item.name.slice(0, 1)}</span>}</span>)}</div></div>
              <div className="flex items-center gap-1.5 text-[9px] text-[#7d869d]"><Info size={10} /> From {insights.games} cached match{insights.games === 1 ? '' : 'es'}. No client action.</div>
            </CardContent>
          ) : <CardContent className="pt-3 text-[10px] text-[#7d869d]">Stage a champion to see saved runes and builds.</CardContent>}
        </Card>

        <Card>
          <CardHeader><CardTitle>Draft context</CardTitle><Users size={16} className="text-[#57e2c2]" /></CardHeader>
          <CardContent className="space-y-3 pt-3">
            <Trait label="Known enemy picks" value={enemyChampionIds.length ? `${enemyChampionIds.length} supplied` : 'None supplied'} tone={enemyChampionIds.length ? 'teal' : 'neutral'} />
            <Trait label="Known allied picks" value={allyChampionIds.length ? `${allyChampionIds.length} supplied` : 'None supplied'} tone={allyChampionIds.length ? 'teal' : 'neutral'} />
            <Trait label="Player role" value={roleLabel(role)} tone="violet" />
            <div className="rounded-xl border border-[#ff5a5f]/15 bg-[#ff5a5f]/[0.04] p-3 text-[9px] leading-relaxed text-[#858da4]">
              Recommendations use confirmed user input and cached Riot data. RiftPilot does not claim a hidden enemy pick.
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="flex items-center justify-between rounded-2xl border border-[#ffc94a]/15 bg-[#ffc94a]/[0.035] px-4 py-3 text-[10px] text-[#858da4]">
        <div className="flex items-center gap-2"><Info size={13} className="text-[#ffc94a]" /> No gameplay action is sent. This room never controls the Riot or League client.</div>
        <button onClick={() => navigate('/settings/diagnostics')} className="font-semibold text-[#ff8a8d] hover:text-[#ffb1a8]">View diagnostics →</button>
      </div>
    </div>
  )
}

function DraftSlot({ slotRole, side, value, options, onChange, isPlayer }: { slotRole: Role; side: 'ally' | 'enemy'; value: string; options: Champion[]; onChange: (value: string) => void; isPlayer?: boolean }) {
  const champion = championById.get(value) ?? null
  return (
    <div className={cn('flex items-center gap-2.5 rounded-xl border px-2 py-1.5', isPlayer ? 'border-[#ff5a5f]/30 bg-[#ff5a5f]/[0.06]' : 'border-white/[0.055] bg-white/[0.015]')}>
      <TeamChampion champion={champion} size="sm" dim={!champion} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-[9px] text-[#858da4]"><span>{isPlayer ? 'You' : side === 'ally' ? 'Ally' : 'Enemy'}</span><span className="h-0.5 w-0.5 rounded-full bg-[#626b82]" /><span>{roleLabel(slotRole)}</span></div>
        <select value={value} onChange={(event) => onChange(event.target.value)} className="mt-0.5 h-6 w-full bg-transparent text-[11px] font-semibold text-white outline-none">
          <option value="" className="bg-[#111827]">Not supplied</option>
          {options.map((option) => <option key={option.id} value={option.id} className="bg-[#111827]">{option.name}</option>)}
        </select>
      </div>
      <span className={cn('text-[8px] font-bold uppercase', side === 'ally' ? 'text-[#57e2c2]/70' : 'text-[#ff7b7e]/60')}>{champion ? 'Set' : 'Open'}</span>
    </div>
  )
}

function Trait({ label, value, tone }: { label: string; value: string; tone: 'teal' | 'violet' | 'neutral' }) {
  return <div className="flex items-center justify-between rounded-xl border border-white/[0.05] bg-white/[0.018] px-3 py-2"><span className="text-[10px] text-[#858da4]">{label}</span><span className={cn('text-[10px] font-semibold', tone === 'teal' ? 'text-[#57e2c2]' : tone === 'violet' ? 'text-[#ff8a8d]' : 'text-[#9ba3b8]')}>{value}</span></div>
}
