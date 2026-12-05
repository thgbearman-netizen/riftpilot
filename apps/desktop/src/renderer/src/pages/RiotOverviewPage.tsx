import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  CircleOff,
  CloudOff,
  Database,
  ExternalLink,
  FlaskConical,
  Link2,
  RefreshCw,
  ShieldCheck,
  Swords,
  Trophy,
  UserRound,
} from 'lucide-react'
import { toast } from 'sonner'
import { championById } from '@shared/champions'
import { computePerformance } from '@shared/analytics'
import { useActiveAccount, useAppStore } from '../store/app-store'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { Badge } from '../components/ui/Badge'
import { Progress } from '../components/ui/Progress'
import { RankBadge } from '../components/rift/RankBadge'
import { StatCard } from '../components/rift/StatCard'
import { ChampionArt } from '../components/rift/ChampionArt'
import { TrendChart } from '../components/rift/TrendChart'
import { MatchRow } from '../components/rift/MatchRow'
import { NoRiotIdentity } from '../components/rift/NoRiotIdentity'
import { Dropdown, DropdownContent, DropdownItem, DropdownLabel, DropdownSeparator, DropdownTrigger } from '../components/ui/Dropdown'
import { cn, getErrorMessage, relativeTime } from '../lib/utils'

export function RiotOverviewPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const session = useAppStore((state) => state.session)
  const active = useActiveAccount()
  const appInfo = useAppStore((state) => state.appInfo)
  const bridge = useAppStore((state) => state.bridge)
  const switchAccount = useAppStore((state) => state.switchAccount)
  const [syncing, setSyncing] = useState(false)

  const { data: matchesResponse } = useQuery({
    queryKey: ['matches', active?.id, 10],
    queryFn: () => window.riftpilot.riot.matches(active!.id, 10, 0),
    enabled: Boolean(active),
  })
  const matches = matchesResponse?.matches ?? []
  const { data: performances } = useQuery({
    queryKey: ['champion-performance', active?.id],
    queryFn: () => window.riftpilot.riot.championPerformance(active!.id),
    enabled: Boolean(active),
  })
  const stats = useMemo(() => computePerformance(matches), [matches])
  const topChampion = performances?.find((champion) => champion.games > 0)
  const topChampionMeta = topChampion ? championById.get(topChampion.championId) : null

  if (!active) {
    return (
      <div className="space-y-5">
        <div><div className="text-[10px] font-bold uppercase tracking-[0.16em] text-violet-300/80">Riot identity</div><h2 className="mt-1 font-display text-2xl font-black tracking-[-0.04em] text-white">Identity, clearly separated.</h2></div>
        <NoRiotIdentity />
      </div>
    )
  }

  const sync = async () => {
    setSyncing(true)
    try {
      const result = await window.riftpilot.riot.sync(active.id)
      await queryClient.invalidateQueries({ queryKey: ['matches', active.id] })
      await queryClient.invalidateQueries({ queryKey: ['champion-performance', active.id] })
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setSyncing(false)
    }
  }

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-[#101018]">
        <div className="absolute inset-y-0 right-0 w-[46%] opacity-80">
          {topChampionMeta ? <ChampionArt champion={topChampionMeta} size="hero" showName={false} rounded="rounded-none" className="h-full w-full" /> : null}
          <div className="absolute inset-0 bg-gradient-to-r from-[#101018] via-[#101018]/70 to-transparent" />
        </div>
        <div className="absolute inset-0 bg-gradient-to-r from-[#101018] via-[#101018]/85 to-transparent" />
        <div className="relative z-10 flex flex-wrap items-end justify-between gap-6 p-6">
          <div>
            <div className="flex items-center gap-2">
              <Badge tone="violet">Riot identity</Badge>
              <Badge tone={active.verified ? 'teal' : 'outline'}>
                {active.verified ? 'Riot Sign-On verified' : 'Public Riot ID'}
              </Badge>
            </div>
            <h1 className="mt-3 font-display text-3xl font-black tracking-[-0.05em] text-white">
              {active.gameName}<span className="text-white/35">#{active.tagLine}</span>
            </h1>
            <div className="mt-1 text-xs text-ghost">{active.region} · Summoner level {active.summonerLevel} · {active.favoriteChampions.length ? active.favoriteChampions.join(', ') : 'No favorite champions yet'}</div>
            <div className="mt-5 flex flex-wrap items-center gap-5">
              <RankBadge tier={active.rankTier} division={active.rankDivision} lp={active.leaguePoints} showLp />
              <div className="h-8 w-px bg-white/10" />
              <div><div className="font-display text-2xl font-extrabold text-teal">{stats.winRate}%</div><div className="text-[9px] uppercase tracking-wider text-ghost">Last 10</div></div>
              <div><div className="font-display text-2xl font-extrabold text-white">{stats.kda.toFixed(2)}</div><div className="text-[9px] uppercase tracking-wider text-ghost">KDA</div></div>
              <div><div className="font-display text-2xl font-extrabold text-white">{active.wins + active.losses}</div><div className="text-[9px] uppercase tracking-wider text-ghost">Season games</div></div>
            </div>
          </div>
          <div className="flex flex-col items-end gap-2">
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => void sync()} disabled={syncing}>
                <RefreshCw size={13} className={syncing ? 'animate-spin' : ''} /> Sync identity
              </Button>
              <Button variant="primary" size="sm" onClick={() => navigate('/champion-select')}>
                <Swords size={13} /> Draft room
              </Button>
            </div>
            <Dropdown>
              <DropdownTrigger asChild>
                <button className="flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-black/20 px-2.5 py-1.5 text-[10px] text-ghost transition hover:text-white">
                  Switch identity <ChevronDown size={12} />
                </button>
              </DropdownTrigger>
              <DropdownContent>
                <DropdownLabel>Linked Riot identities</DropdownLabel>
                {(session?.riotAccounts ?? []).map((account) => (
                  <DropdownItem key={account.id} onSelect={() => void switchAccount(account.id).catch((error) => toast.error(getErrorMessage(error)))}>
                    <span className={cn('h-2 w-2 rounded-full', account.isActive ? 'bg-violet-400' : 'bg-ghost/40')} />
                    {account.gameName}#{account.tagLine}
                    <span className="ml-auto text-[9px] text-ghost">{account.region}</span>
                  </DropdownItem>
                ))}
                <DropdownSeparator />
                <DropdownItem onSelect={() => navigate('/settings?tab=riot')}><Link2 size={13} /> Manage identities</DropdownItem>
              </DropdownContent>
            </Dropdown>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-4 gap-3 max-lg:grid-cols-2">
        <StatCard label="Ranked solo" value={`${active.rankTier} ${active.rankDivision}`} detail={`${active.leaguePoints} LP · ${active.wins}W ${active.losses}L`} icon={Trophy} tone="gold" />
        <StatCard label="Ten-match form" value={`${stats.winRate}%`} detail={`${stats.currentStreak.count} game ${stats.currentStreak.type} streak`} icon={Activity} tone="teal" />
        <StatCard label="Champion depth" value={String(performances?.filter((item) => item.games > 0).length ?? 0)} detail="Champions played" icon={Swords} tone="violet" />
        <StatCard label="Cache state" value={`${matches.length} games`} detail={`Synced ${active.lastSyncedAt ? relativeTime(active.lastSyncedAt) : 'never'}`} icon={Database} tone="rose" />
      </div>

      <div className="grid grid-cols-[1.35fr_0.65fr] gap-5 max-xl:grid-cols-1">
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <div><CardTitle>Recent form</CardTitle><p className="mt-1 text-[11px] text-ghost">Based on your last ten cached matches.</p></div>
              <Badge tone="teal">{stats.consistency}% consistent</Badge>
            </CardHeader>
            <CardContent className="pt-3">
              <TrendChart stats={stats} height={210} />
              <div className="mt-3 grid grid-cols-2 gap-4 border-t border-white/[0.055] pt-4 sm:grid-cols-4">
                <div><div className="text-[9px] uppercase tracking-wider text-ghost">Avg deaths</div><div className={`mt-1 text-sm font-bold ${stats.avgDeaths <= 4 ? 'text-teal' : 'text-gold'}`}>{stats.avgDeaths}</div></div>
                <div><div className="text-[9px] uppercase tracking-wider text-ghost">CS / min</div><div className="mt-1 text-sm font-bold text-white">{stats.avgCsPerMin}</div></div>
                <div><div className="text-[9px] uppercase tracking-wider text-ghost">Damage / min</div><div className="mt-1 text-sm font-bold text-white">{stats.avgDamagePerMin}</div></div>
                <div><div className="text-[9px] uppercase tracking-wider text-ghost">Vision / game</div><div className="mt-1 text-sm font-bold text-white">{stats.avgVisionScore}</div></div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div><CardTitle>Champion mastery</CardTitle><p className="mt-1 text-[11px] text-ghost">From your synced matches.</p></div>
              <Button variant="ghost" size="sm" onClick={() => navigate('/champions')}>Open pool <ArrowRight size={12} /></Button>
            </CardHeader>
            <CardContent className="space-y-2 pt-3">
              {(performances ?? []).slice(0, 5).map((item) => {
                const champion = championById.get(item.championId)
                if (!champion) return null
                return (
                  <button key={item.championId} onClick={() => navigate(`/champions?champion=${champion.id}`)} className="flex w-full items-center gap-3 rounded-xl border border-white/[0.05] bg-white/[0.018] p-2.5 text-left transition hover:border-violet-400/20 hover:bg-white/[0.035]">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl text-[10px] font-black text-white" style={{ background: `linear-gradient(135deg, ${champion.accent}66, ${champion.secondary})` }}>{champion.name.slice(0, 2)}</div>
                    <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><span className="text-xs font-bold text-white">{champion.name}</span><span className="text-[9px] text-ghost">Mastery {item.masteryLevel}</span></div><div className="mt-0.5 text-[9px] text-ghost">{item.games} games · {item.kda.toFixed(2)} KDA</div></div>
                    <div className="text-right"><div className={cn('text-sm font-bold', item.winRate >= 50 ? 'text-teal' : 'text-rose')}>{item.winRate}%</div><div className="text-[8px] uppercase tracking-wider text-ghost">win rate</div></div>
                    <Progress value={item.winRate} tone={item.winRate >= 50 ? 'teal' : 'rose'} className="w-16" />
                  </button>
                )
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><div><CardTitle>Recent results</CardTitle><p className="mt-1 text-[11px] text-ghost">Match-V5-shaped cached data. Open a game for the full viewer.</p></div><Button variant="ghost" size="sm" onClick={() => navigate('/matches')}>View all <ArrowRight size={12} /></Button></CardHeader>
            <CardContent className="space-y-2 pt-3">{matches.slice(0, 4).map((match) => <MatchRow key={match.id} match={match} compact />)}</CardContent>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader><CardTitle>Identity boundary</CardTitle><ShieldCheck size={16} className="text-teal" /></CardHeader>
            <CardContent className="space-y-3 pt-3">
              <BoundaryRow icon={UserRound} label="RiftPilot account" value={session?.user.displayName ?? 'Unknown'} tone="violet" />
              <BoundaryRow icon={Link2} label="Linked Riot identity" value={`${active.gameName}#${active.tagLine}`} tone="gold" />
              <BoundaryRow icon={Activity} label="Local client identity" value="Not inferred from process" tone="teal" />
              <div className="rounded-xl border border-gold/15 bg-gold/[0.04] p-3 text-[10px] leading-relaxed text-ghost">
                These are separate records. A linked Riot identity is never assumed to be the account signed into a local League client.
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Bridge health</CardTitle><Badge tone={bridge?.connected ? 'teal' : 'outline'}>{bridge?.mode ?? 'OFFLINE'}</Badge></CardHeader>
            <CardContent className="space-y-3 pt-3">
              <div className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-black/20 p-3">
                <div><div className="text-[8px] uppercase tracking-wider text-ghost">Client state</div><div className="mt-0.5 text-[11px] font-semibold text-white">{bridge?.api.reachable ? 'API reachable' : 'API offline'}</div></div>
                <span className={cn('h-2 w-2 rounded-full', bridge?.connected ? 'bg-teal' : 'bg-ghost')} />
              </div>
              <div className="flex items-center justify-between text-[10px]"><span className="text-ghost">Riot API</span><span className={appInfo?.riotApiConfigured ? 'text-teal' : 'text-ghost'}>{appInfo?.riotApiConfigured ? 'Configured' : 'Not configured'}</span></div>
              <div className="flex items-center justify-between text-[10px]"><span className="text-ghost">Riot Sign-On</span><span className="text-ghost">Not connected</span></div>
              <div className="flex items-center justify-between text-[10px]"><span className="text-ghost">Local game client</span><span className={bridge?.process.leagueClientDetected ? 'text-teal' : 'text-ghost'}>{bridge?.process.leagueClientDetected ? 'Detected' : 'Waiting'}</span></div>
              <Button variant="secondary" size="sm" className="w-full" onClick={() => navigate('/settings/diagnostics')}><Activity size={13} /> Open diagnostics</Button>
            </CardContent>
          </Card>

          <Card className="border-violet-400/12 bg-gradient-to-br from-violet-500/[0.08] to-transparent">
            <CardContent className="p-4">
              <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.14em] text-violet-200"><CloudOff size={11} /> No Riot account linked</div>
              <p className="mt-2 text-[10px] leading-relaxed text-ghost">This profile is a {active.verified ? 'Riot Sign-On verified identity' : 'public Riot ID link'}. Cached matches come from official Match-V5 data. No Riot password is stored.</p>
              <button onClick={() => navigate('/settings?tab=riot')} className="mt-2 flex items-center gap-1 text-[10px] font-semibold text-violet-300">Manage Riot identities <ExternalLink size={10} /></button>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-2"><FlaskConical size={14} className="text-gold" /><span className="text-[11px] font-semibold text-white">Data provenance</span></div>
              <p className="mt-1.5 text-[10px] leading-relaxed text-ghost">Match history comes from the official Riot API via the server-side key. Ownership is verified through an approved Riot Sign-On flow.</p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

function BoundaryRow({ icon: Icon, label, value, tone }: { icon: React.ComponentType<{ size?: number; className?: string }>; label: string; value: string; tone: 'violet' | 'gold' | 'teal' }) {
  const tones = { violet: 'text-violet-300 bg-violet-500/10', gold: 'text-gold bg-gold/10', teal: 'text-teal bg-teal/10' }
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.05] bg-white/[0.018] p-2.5">
      <span className={cn('flex h-7 w-7 items-center justify-center rounded-lg', tones[tone])}><Icon size={13} /></span>
      <div className="min-w-0"><div className="text-[8px] uppercase tracking-wider text-ghost">{label}</div><div className="truncate text-[10px] font-semibold text-mist">{value}</div></div>
      <CheckCircle2 size={12} className="ml-auto shrink-0 text-teal/70" />
    </div>
  )
}
