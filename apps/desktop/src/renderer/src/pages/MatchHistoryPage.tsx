import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, ClipboardCheck, Download, Filter, Loader2, RefreshCw, Search, Trophy } from 'lucide-react'
import { toast } from 'sonner'
import { championById } from '@shared/champions'
import { computePerformance } from '@shared/analytics'
import type { QueueType } from '@shared/types'
import { useActiveAccount, useAppStore } from '../store/app-store'
import { Button } from '../components/ui/Button'
import { Badge } from '../components/ui/Badge'
import { Select } from '../components/ui/Input'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card'
import { MatchRow } from '../components/rift/MatchRow'
import { TrendChart } from '../components/rift/TrendChart'
import { StatCard } from '../components/rift/StatCard'
import { NoRiotIdentity } from '../components/rift/NoRiotIdentity'
import { cn, dayLabel, getErrorMessage, queueLabel } from '../lib/utils'

type ResultFilter = 'ALL' | 'WIN' | 'LOSS'

export function MatchHistoryPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const active = useActiveAccount()
  const bridge = useAppStore((state) => state.bridge)
  const [limit, setLimit] = useState(10)
  const [queue, setQueue] = useState<QueueType | 'ALL'>('ALL')
  const [result, setResult] = useState<ResultFilter>('ALL')
  const [championFilter, setChampionFilter] = useState('ALL')
  const [syncing, setSyncing] = useState(false)

  const { data: matchesResponse, isLoading } = useQuery({
    queryKey: ['matches', active?.id, limit],
    queryFn: () => window.riftpilot.riot.matches(active!.id, limit, 0),
    enabled: Boolean(active),
  })
  const matches = matchesResponse?.matches ?? []
  const hasMore = Boolean(matchesResponse?.hasMore)

  const championOptions = useMemo(() => {
    const ids = new Set(matches.map((match) => match.championId))
    return Array.from(ids).map((id) => ({ id, name: championById.get(id)?.name ?? id }))
  }, [matches])

  const filtered = matches.filter((match) => {
    if (queue !== 'ALL' && match.queue !== queue) return false
    if (result === 'WIN' && !match.win) return false
    if (result === 'LOSS' && match.win) return false
    if (championFilter !== 'ALL' && match.championId !== championFilter) return false
    return true
  })

  const stats = useMemo(() => computePerformance(matches.slice(0, 10)), [matches])
  const grouped = useMemo(() => {
    const groups: Array<{ day: string; matches: typeof filtered }> = []
    for (const match of filtered) {
      const day = dayLabel(match.playedAt)
      const last = groups[groups.length - 1]
      if (!last || last.day !== day) groups.push({ day, matches: [match] })
      else last.matches.push(match)
    }
    return groups
  }, [filtered])

  if (!active) return <NoRiotIdentity title="Link an identity to load match history" />

  const sync = async () => {
    setSyncing(true)
    try {
      const result = await window.riftpilot.riot.sync(active.id)
      await queryClient.invalidateQueries({ queryKey: ['matches', active.id] })
      await queryClient.invalidateQueries({ queryKey: ['champion-performance', active.id] })
      await queryClient.invalidateQueries({ queryKey: ['analyst-report', active.id] })
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setSyncing(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-violet-300/80">Ten-match review</div>
          <h2 className="mt-1 font-display text-2xl font-black tracking-[-0.04em] text-white">Match history</h2>
          <p className="mt-1 text-xs text-ghost">Match cards use cached data. Missing fields stay blank.</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={active.verified ? 'teal' : 'outline'}>{active.verified ? 'Verified identity' : 'Public Riot ID'}</Badge>
          <Button variant="secondary" size="sm" onClick={() => void sync()} disabled={syncing}><RefreshCw size={13} className={syncing ? 'animate-spin' : ''} /> Sync</Button>
          <Button variant="primary" size="sm" onClick={() => navigate('/analyst')}><ClipboardCheck size={13} /> Review</Button>
        </div>
      </div>

      <div className="grid grid-cols-[1.4fr_0.6fr] gap-5 max-xl:grid-cols-1">
        <Card>
          <CardHeader>
            <div><CardTitle>Form curve</CardTitle><p className="mt-1 text-[11px] text-ghost">Last ten cached games. Filters apply to this list.</p></div>
            <Badge tone="teal">{stats.winRate}% WR</Badge>
          </CardHeader>
          <CardContent className="pt-2">
            <TrendChart stats={stats} height={185} />
          </CardContent>
        </Card>
        <div className="grid grid-cols-2 gap-3">
          <StatCard label="Record" value={`${stats.wins}–${stats.losses}`} detail="Latest ten" icon={Trophy} tone="teal" />
          <StatCard label="KDA" value={stats.kda.toFixed(2)} detail={`${stats.avgKills} / ${stats.avgDeaths} / ${stats.avgAssists}`} icon={Trophy} tone="violet" />
          <StatCard label="CS / min" value={String(stats.avgCsPerMin)} detail={`${stats.consistency}% consistency`} icon={Trophy} tone="gold" />
          <StatCard label="Damage / min" value={String(stats.avgDamagePerMin)} detail={`${stats.avgVisionScore} vision / game`} icon={Trophy} tone="rose" />
        </div>
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.055] p-3">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-ghost"><Filter size={12} /> Filter</div>
          <Select value={queue} onChange={(event) => setQueue(event.target.value as QueueType | 'ALL')} className="h-8 w-[146px] text-[10px]">
            <option value="ALL">All queues</option>
            <option value="RANKED_SOLO">Ranked Solo</option>
            <option value="RANKED_FLEX">Ranked Flex</option>
            <option value="NORMAL">Normal Draft</option>
            <option value="ARAM">ARAM</option>
          </Select>
          <Select value={championFilter} onChange={(event) => setChampionFilter(event.target.value)} className="h-8 w-[146px] text-[10px]">
            <option value="ALL">All champions</option>
            {championOptions.map((champion) => <option key={champion.id} value={champion.id}>{champion.name}</option>)}
          </Select>
          <div className="flex rounded-lg border border-white/[0.06] bg-black/20 p-0.5">
            {(['ALL', 'WIN', 'LOSS'] as ResultFilter[]).map((item) => (
              <button key={item} onClick={() => setResult(item)} className={cn('rounded px-2 py-1 text-[9px] font-bold', result === item ? 'bg-white/[0.08] text-white' : 'text-ghost')}>{item === 'ALL' ? 'All' : item === 'WIN' ? 'Wins' : 'Losses'}</button>
            ))}
          </div>
          <div className="ml-auto text-[10px] text-ghost">{filtered.length} shown · {matches.length} cached</div>
        </div>
        <CardContent className="space-y-4 p-3">
          {isLoading ? (
            <div className="space-y-2">{[1, 2, 3, 4, 5].map((index) => <div key={index} className="h-[65px] animate-pulse rounded-xl bg-white/[0.03]" />)}</div>
          ) : grouped.length ? (
            grouped.map((group) => (
              <div key={group.day}>
                <div className="mb-2 flex items-center gap-3 px-1"><span className="text-[9px] font-bold uppercase tracking-[0.14em] text-ghost">{group.day}</span><div className="h-px flex-1 bg-white/[0.05]" /><span className="text-[9px] text-ghost">{group.matches.length} games</span></div>
                <div className="space-y-2">{group.matches.map((match) => <MatchRow key={match.id} match={match} />)}</div>
              </div>
            ))
          ) : (
            <div className="rounded-xl border border-dashed border-white/10 p-8 text-center text-xs text-ghost">No matches match these filters.</div>
          )}
          {hasMore && limit < 50 ? (
            <div className="flex justify-center pt-2">
              <Button variant="secondary" size="sm" onClick={() => setLimit((value) => Math.min(50, value + 10))}>
                Load more <ChevronDown size={13} />
              </Button>
            </div>
          ) : matches.length > 0 ? (
            <div className="pt-1 text-center text-[9px] text-ghost/60">End of local cache. 'Riot Match-V5 sync is available when a server-side Riot key is configured.'</div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  )
}
