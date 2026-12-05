import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowUpRight, Crown, Filter, Search, Shield, Sparkles, Swords, Target, TrendingUp, Wand2 } from 'lucide-react'
import type { Champion, Role } from '@shared/types'
import { championById, champions } from '@shared/champions'
import { useActiveAccount, useAppStore } from '../store/app-store'
import { Button } from '../components/ui/Button'
import { Badge } from '../components/ui/Badge'
import { Input } from '../components/ui/Input'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card'
import { Progress } from '../components/ui/Progress'
import { ChampionArt, ChampionSquare } from '../components/rift/ChampionArt'
import { NoRiotIdentity } from '../components/rift/NoRiotIdentity'
import { useChampionInsights } from '../hooks/use-champion-insights'
import { cn, roleLabel } from '../lib/utils'

const ROLES: Role[] = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']

export function ChampionPoolPage() {
  const active = useActiveAccount()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<Role | 'ALL'>('ALL')
  const [view, setView] = useState<'mine' | 'all'>('mine')
  const [sort, setSort] = useState<'mastery' | 'winrate' | 'games'>('mastery')

  const { data: performances } = useQuery({
    queryKey: ['champion-performance', active?.id],
    queryFn: () => window.riftpilot.riot.championPerformance(active!.id),
    enabled: Boolean(active),
  })

  const myChampionIds = new Set((performances ?? []).map((item) => item.championId))
  const pool = (performances ?? [])
    .filter((item) => item.games > 0 || item.masteryPoints > 0)
    .filter((item) => roleFilter === 'ALL' || item.roles.includes(roleFilter))
    .filter((item) => (championById.get(item.championId)?.name ?? '').toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => {
      if (sort === 'winrate') return b.winRate - a.winRate || b.games - a.games
      if (sort === 'games') return b.games - a.games
      return b.masteryPoints - a.masteryPoints
    })

  const allChampions = useMemo(
    () =>
      champions
        .filter((champion) => roleFilter === 'ALL' || champion.roles.includes(roleFilter))
        .filter((champion) => champion.name.toLowerCase().includes(search.toLowerCase()))
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name)),
    [roleFilter, search],
  )

  const selectedId = params.get('champion')
  const selectedPerf = performances?.find((item) => item.championId === selectedId)
  const selectedChampion =
    championById.get(selectedId ?? '') ??
    championById.get(pool[0]?.championId ?? '') ??
    champions[0]!
  const { data: insights } = useChampionInsights(active?.id, selectedChampion?.id)

  useEffect(() => {
    if (!selectedId && myChampionIds.size > 0 && pool[0]) {
      setParams({ champion: pool[0].championId }, { replace: true })
    }
  }, [selectedId, myChampionIds.size, pool, setParams])

  if (!active) return <NoRiotIdentity title="Link an identity to build your champion pool" />

  const bestWin = [...pool].filter((item) => item.games >= 2).sort((a, b) => b.winRate - a.winRate)[0]
  const totalGames = pool.reduce((sum, item) => sum + item.games, 0)
  const totalMastery = pool.reduce((sum, item) => sum + item.masteryPoints, 0)
  const favoriteRole = active.preferredRoles[0] ?? 'MID'

  const selectChampion = (champion: Champion) => {
    setParams({ champion: champion.id })
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-violet-300/80">Champion pool</div>
          <h2 className="mt-1 font-display text-2xl font-black tracking-[-0.04em] text-white">Your champion pool</h2>
          <p className="mt-1 text-xs text-ghost">Mastery and results appear where this account has cached matches.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-white/[0.07] bg-black/20 p-0.5">
            <button onClick={() => setView('mine')} className={cn('rounded-md px-2.5 py-1.5 text-[10px] font-semibold transition', view === 'mine' ? 'bg-white/[0.08] text-white' : 'text-ghost')}>My pool</button>
            <button onClick={() => setView('all')} className={cn('rounded-md px-2.5 py-1.5 text-[10px] font-semibold transition', view === 'all' ? 'bg-white/[0.08] text-white' : 'text-ghost')}>All champions</button>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg border border-white/[0.07] bg-black/20 px-2.5 py-1.5 text-[10px] text-ghost"><Shield size={12} className="text-teal" /> {active.verified ? 'Verified identity' : 'Public Riot ID'}</div>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-3 max-lg:grid-cols-2">
        <PoolStat label="Pool size" value={String(pool.length)} detail="Champions played" icon={Swords} />
        <PoolStat label="Best win rate" value={bestWin ? `${bestWin.winRate}%` : '—'} detail={bestWin ? championById.get(bestWin.championId)?.name ?? '' : 'Needs 2+ games'} icon={TrendingUp} />
        <PoolStat label="Cached games" value={String(totalGames)} detail="Across the current pool" icon={Target} />
        <PoolStat label="Mastery" value={`${Math.round(totalMastery / 1000)}k`} detail={`Primary role: ${roleLabel(favoriteRole)}`} icon={Crown} />
      </div>

      <div className="grid grid-cols-[1fr_330px] gap-5 max-xl:grid-cols-1">
        <Card>
          <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.055] p-3">
            <div className="relative min-w-[180px] flex-1">
              <Search size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ghost" />
              <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search champion" className="h-9 pl-8 text-xs" />
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-white/[0.06] bg-black/20 p-0.5">
              <button onClick={() => setRoleFilter('ALL')} className={cn('rounded px-2 py-1 text-[9px] font-bold', roleFilter === 'ALL' ? 'bg-white/[0.08] text-white' : 'text-ghost')}>ALL</button>
              {ROLES.map((role) => (
                <button key={role} onClick={() => setRoleFilter(role)} className={cn('rounded px-2 py-1 text-[9px] font-bold', roleFilter === role ? 'bg-white/[0.08] text-white' : 'text-ghost')}>{roleLabel(role)}</button>
              ))}
            </div>
            {view === 'mine' ? (
              <select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)} className="h-9 rounded-lg border border-white/[0.06] bg-black/20 px-2 text-[10px] text-mist outline-none">
                <option value="mastery">Sort: Mastery</option>
                <option value="winrate">Sort: Win rate</option>
                <option value="games">Sort: Games</option>
              </select>
            ) : null}
          </div>
          <CardContent className="p-3">
            {view === 'mine' ? (
              pool.length ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 2xl:grid-cols-4">
                  {pool.map((item) => {
                    const champion = championById.get(item.championId)
                    if (!champion) return null
                    return <PoolCard key={item.championId} champion={champion} stats={item} selected={selectedChampion.id === champion.id} onClick={() => selectChampion(champion)} />
                  })}
                </div>
              ) : (
                <div className="flex min-h-[320px] flex-col items-center justify-center gap-2 text-center">
                  <Filter size={22} className="text-violet-300" />
                  <div className="text-sm font-semibold text-white">No champions match the filter</div>
                  <p className="max-w-xs text-[11px] text-ghost">Try another role or search. A champion appears here after a cached game or when a mastery record exists.</p>
                  <Button variant="secondary" size="sm" onClick={() => { setSearch(''); setRoleFilter('ALL') }}>Reset filters</Button>
                </div>
              )
            ) : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 2xl:grid-cols-5">
                {allChampions.map((champion) => (
                  <button key={champion.id} onClick={() => selectChampion(champion)} className={cn('group overflow-hidden rounded-xl border text-left transition', selectedChampion.id === champion.id ? 'border-violet-400/30 bg-violet-500/[0.06]' : 'border-white/[0.055] bg-white/[0.015] hover:border-white/12 hover:bg-white/[0.03]')}>
                    <div className="relative h-24"><ChampionArt champion={champion} showName={false} rounded="rounded-none" className="h-full w-full" /><div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[#0f0f16] to-transparent" /></div>
                    <div className="p-2">
                      <div className="truncate text-[11px] font-bold text-white">{champion.name}</div>
                      <div className="mt-0.5 flex items-center gap-1 text-[8px] text-ghost">{champion.roles.map(roleLabel).join(' · ')}{myChampionIds.has(champion.id) ? <span className="ml-auto h-1.5 w-1.5 rounded-full bg-teal" /> : null}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <aside className="space-y-4">
          <Card className="overflow-hidden">
            <div className="relative h-36">
              <ChampionArt champion={selectedChampion} showName={false} size="lg" rounded="rounded-none" className="h-full w-full" />
              <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#101018] to-transparent" />
              <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between">
                <div><h3 className="font-display text-2xl font-black tracking-[-0.04em] text-white">{selectedChampion.name}</h3><p className="text-[10px] text-white/55">{selectedChampion.title}</p></div>
                <Badge tone="outline" className="bg-black/35">{selectedChampion.difficulty}</Badge>
              </div>
            </div>
            <CardContent className="pt-4">
              {selectedPerf ? (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    <MiniStat label="Win rate" value={`${selectedPerf.winRate}%`} tone={selectedPerf.winRate >= 50 ? 'teal' : 'rose'} />
                    <MiniStat label="Games" value={String(selectedPerf.games)} />
                    <MiniStat label="KDA" value={selectedPerf.kda.toFixed(2)} />
                  </div>
                  <div className="mt-3">
                    <div className="mb-1 flex items-center justify-between text-[9px] text-ghost"><span>Mastery {selectedPerf.masteryLevel}</span><span>{Math.round(selectedPerf.masteryPoints / 1000)}k points</span></div>
                    <Progress value={Math.min(100, selectedPerf.masteryLevel * 8)} tone="violet" />
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <MiniStat label="Avg K" value={String(selectedPerf.kills)} small />
                    <MiniStat label="Avg D" value={String(selectedPerf.deaths)} tone={selectedPerf.deaths <= 5 ? 'teal' : 'rose'} small />
                    <MiniStat label="Avg A" value={String(selectedPerf.assists)} small />
                  </div>
                </>
              ) : (
                <div className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] p-3 text-[10px] leading-relaxed text-ghost">No matches on this champion yet. Draft advice will use role fit and team context.</div>
              )}
              <div className="mt-4 rounded-xl border border-white/[0.06] bg-black/20 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.12em] text-[#ff8a8d]"><Wand2 size={11} /> Recent loadout</div>
                  <button onClick={() => navigate(`/loadouts?champion=${selectedChampion.id}`)} className="text-[9px] font-semibold text-[#ff8a8d] hover:text-[#ffb1a8]">Open builder</button>
                </div>
                {insights && insights.games > 0 ? (
                  <div className="mt-2 space-y-2">
                    <div>
                      <div className="text-[10px] font-semibold text-white">{insights.runePages[0]?.primaryTree ?? 'No rune page'} {insights.runePages[0]?.keystone ? `· ${insights.runePages[0].keystone}` : ''}</div>
                      <div className="text-[9px] text-[#7d869d]">{insights.runePages[0] ? `${insights.runePages[0].games} games · ${insights.runePages[0].winRate}% win rate` : 'No rune page yet'}</div>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {(insights.builds[0]?.items ?? []).map((item) => (
                        <span key={`${item.id}-${item.name}`} title={item.name} className="flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.08] bg-white/[0.03]">
                          {item.iconUrl ? <img src={item.iconUrl} alt={item.name} className="h-5 w-5 rounded" loading="lazy" /> : <span className="text-[7px] text-[#7d869d]">{item.name.slice(0, 1)}</span>}
                        </span>
                      ))}
                    </div>
                    <div className="text-[9px] text-[#7d869d]">{insights.builds[0] ? `Top final build · ${insights.builds[0].games} games · ${insights.builds[0].winRate}% WR` : 'No recent build'}</div>
                  </div>
                ) : (
                  <p className="mt-1.5 text-[10px] leading-relaxed text-[#7d869d]">No runes or builds yet. Open the builder to make one.</p>
                )}
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {selectedChampion.tags.map((tag) => <Badge key={tag} tone="outline">{tag}</Badge>)}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Draft note</CardTitle><Sparkles size={15} className="text-gold" /></CardHeader>
            <CardContent className="pt-3">
              <p className="text-[10px] leading-relaxed text-ghost">
                {selectedPerf
                  ? selectedPerf.games >= 3
                    ? `${selectedChampion.name} has ${selectedPerf.games} games. Recent results are included in the draft view.`
                    : `${selectedPerf.games} game${selectedPerf.games === 1 ? '' : 's'} on record. Draft advice will stay conservative.`
                  : 'No games on this champion yet. Draft advice uses role fit.'}
              </p>
              <div className="mt-3 flex items-center gap-1.5 text-[9px] text-ghost"><ArrowUpRight size={11} className="text-violet-300" /> Open the Draft Room to try this pick.</div>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  )
}

function PoolStat({ label, value, detail, icon: Icon }: { label: string; value: string; detail: string; icon: React.ComponentType<{ size?: number; className?: string }> }) {
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-panel/80 p-4">
      <div className="flex items-center justify-between"><span className="text-[9px] font-bold uppercase tracking-[0.14em] text-ghost">{label}</span><Icon size={14} className="text-violet-300/80" /></div>
      <div className="mt-2 font-display text-2xl font-extrabold tracking-tight text-white">{value}</div>
      <div className="mt-0.5 truncate text-[10px] text-ghost">{detail}</div>
    </div>
  )
}

function PoolCard({ champion, stats, selected, onClick }: { champion: Champion; stats: { winRate: number; games: number; kda: number; masteryLevel: number; masteryPoints: number; kills: number; deaths: number; assists: number }; selected: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className={cn('group overflow-hidden rounded-xl border text-left transition-all', selected ? 'border-violet-400/35 bg-violet-500/[0.07] shadow-[0_0_0_1px_rgba(155,92,255,0.12)]' : 'border-white/[0.055] bg-white/[0.018] hover:border-white/12 hover:bg-white/[0.035]')}>
      <div className="relative h-28">
        <ChampionArt champion={champion} showName={false} rounded="rounded-none" className="h-full w-full" />
        <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[#0f0f16] to-transparent" />
        <div className="absolute left-2 top-2 flex gap-1"><Badge tone="outline" className="h-5 bg-black/35 text-[8px]">M{stats.masteryLevel}</Badge></div>
        <div className="absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-lg bg-black/45 text-[9px] font-black text-white/80">{stats.games}g</div>
      </div>
      <div className="p-2.5">
        <div className="flex items-center justify-between gap-1"><span className="truncate text-xs font-bold text-white">{champion.name}</span><span className={cn('text-[11px] font-bold', stats.winRate >= 50 ? 'text-teal' : 'text-rose')}>{stats.winRate}%</span></div>
        <div className="mt-0.5 flex items-center justify-between text-[9px] text-ghost"><span>{stats.kda.toFixed(2)} KDA</span><span>{champion.roles.map(roleLabel).join(' · ')}</span></div>
      </div>
    </button>
  )
}

function MiniStat({ label, value, tone, small }: { label: string; value: string; tone?: 'teal' | 'rose'; small?: boolean }) {
  return (
    <div className="rounded-lg border border-white/[0.05] bg-white/[0.018] p-2">
      <div className="text-[8px] uppercase tracking-wider text-ghost">{label}</div>
      <div className={cn('mt-0.5 font-display font-extrabold', small ? 'text-xs' : 'text-sm', tone === 'teal' ? 'text-teal' : tone === 'rose' ? 'text-rose' : 'text-white')}>{value}</div>
    </div>
  )
}
