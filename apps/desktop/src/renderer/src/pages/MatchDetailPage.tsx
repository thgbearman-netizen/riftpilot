import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
  ArrowLeft,
  ChevronRight,
  Clock3,
  Crosshair,
  Crown,
  Eye,
  Flag,
  Gamepad2,
  GitBranch,
  Loader2,
  MapPin,
  Shield,
  Sparkles,
  Swords,
  Target,
  TrendingUp,
  Trophy,
  Zap,
} from 'lucide-react'
import { championById } from '@shared/champions'
import { useActiveAccount } from '../store/app-store'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/Tabs'
import { ChampionArt, ChampionSquare } from '../components/rift/ChampionArt'
import { cn, formatCompact, formatDuration, formatMinutes, kda, queueLabel, relativeTime, roleLabel, shortDate } from '../lib/utils'

export function MatchDetailPage() {
  const { matchId } = useParams()
  const navigate = useNavigate()
  const active = useActiveAccount()
  const [minute, setMinute] = useState<number | null>(null)

  const { data: match, isLoading, error } = useQuery({
    queryKey: ['match', matchId],
    queryFn: () => window.riftpilot.riot.match(matchId!),
    enabled: Boolean(matchId),
  })

  const chartData = useMemo(() => {
    if (!match) return []
    return [...match.participants]
      .sort((a, b) => b.damage - a.damage)
      .map((participant) => ({ name: championById.get(participant.championId)?.name ?? participant.championName, damage: participant.damage, team: participant.team, player: participant.isPlayer }))
  }, [match])

  if (isLoading) {
    return <div className="flex h-[60vh] items-center justify-center"><Loader2 size={22} className="animate-spin text-violet-300" /></div>
  }
  if (error || !match) {
    return (
      <div className="flex h-[60vh] flex-col items-center justify-center gap-3 text-center">
        <h2 className="font-display text-xl font-bold text-white">Match unavailable</h2>
        <p className="text-xs text-ghost">This game is not in the local cache or could not be loaded.</p>
        <Button variant="secondary" size="sm" onClick={() => navigate('/matches')}>Back to match history</Button>
      </div>
    )
  }

  const champion = championById.get(match.championId)
  const maxMinute = Math.round(match.gameDurationSeconds / 60)
  const selectedMinute = minute ?? maxMinute
  const visibleEvents = match.timeline.filter((event) => event.minute <= selectedMinute)
  const player = match.participants.find((participant) => participant.isPlayer)
  const allies = match.participants.filter((participant) => participant.team === 'blue')
  const enemies = match.participants.filter((participant) => participant.team === 'red')
  const playerTeam = match.participants.filter((participant) => participant.team === (player?.team ?? 'blue'))

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <button onClick={() => navigate('/matches')} className="flex items-center gap-1.5 text-[11px] font-semibold text-ghost transition hover:text-white"><ArrowLeft size={14} /> Match history</button>
        <div className="flex items-center gap-2">
          <Badge tone="outline">Patch {match.patch}</Badge>
          <Badge tone={match.win ? 'teal' : 'rose'}>{match.win ? 'Victory' : 'Defeat'}</Badge>
          <Badge tone="outline">{queueLabel(match.queue)}</Badge>
        </div>
      </div>

      <section className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-[#101018]">
        <div className="absolute inset-y-0 right-0 w-[44%] opacity-75">
          {champion ? <ChampionArt champion={champion} size="hero" showName={false} rounded="rounded-none" className="h-full w-full" /> : null}
          <div className="absolute inset-0 bg-gradient-to-r from-[#101018] via-[#101018]/70 to-transparent" />
        </div>
        <div className="absolute inset-0 bg-gradient-to-r from-[#101018] via-[#101018]/88 to-transparent" />
        <div className="relative z-10 flex flex-wrap items-end justify-between gap-5 p-6">
          <div className="flex items-start gap-4">
            {champion ? <ChampionSquare champion={champion} className="h-16 w-16 rounded-2xl" /> : null}
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-violet-300/80">{roleLabel(match.role)} · {shortDate(match.playedAt)}</div>
              <h1 className="mt-1 font-display text-3xl font-black tracking-[-0.05em] text-white">
                {match.championName}
                <span className={cn('ml-3 text-lg font-extrabold', match.win ? 'text-teal' : 'text-rose')}>{match.win ? 'Win' : 'Loss'}</span>
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-4 text-sm">
                <span className="font-mono font-semibold text-white">{match.kills} <span className="text-ghost">/</span> <span className="text-rose">{match.deaths}</span> <span className="text-ghost">/</span> {match.assists}</span>
                <span className="text-ghost">{kda(match.kills, match.deaths, match.assists)} KDA</span>
                <span className="text-ghost">{formatDuration(match.gameDurationSeconds)}</span>
                <span className="text-ghost">{match.csPerMin} CS/min</span>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <MetricPill label="Damage" value={formatCompact(match.damage)} icon={Swords} />
            <MetricPill label="Vision" value={String(match.visionScore)} icon={Eye} />
            <MetricPill label="Gold" value={formatCompact(match.gold)} icon={Trophy} />
            <MetricPill label="Damage share" value={`${match.damageShare}%`} icon={TrendingUp} />
          </div>
        </div>
      </section>

      <div className="grid grid-cols-[1.4fr_0.6fr] gap-5 max-xl:grid-cols-1">
        <div className="space-y-5">
          <Tabs defaultValue="overview">
            <TabsList className="w-full justify-start">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="scoreboard">Scoreboard</TabsTrigger>
              <TabsTrigger value="timeline">Timeline</TabsTrigger>
              <TabsTrigger value="review">Review</TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="space-y-5">
              <Card>
                <CardHeader><div><CardTitle>Damage map</CardTitle><p className="mt-1 text-[11px] text-ghost">Damage to champions.</p></div><Badge tone="violet">10 players</Badge></CardHeader>
                <CardContent className="pt-2">
                  <div className="h-[260px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData} layout="vertical" margin={{ left: 12, right: 18, top: 4, bottom: 4 }}>
                        <CartesianGrid horizontal={false} stroke="rgba(255,255,255,0.05)" />
                        <XAxis type="number" hide />
                        <YAxis dataKey="name" type="category" axisLine={false} tickLine={false} width={78} tick={{ fill: '#8c8c9c', fontSize: 9 }} />
                        <Tooltip cursor={{ fill: 'rgba(255,255,255,0.03)' }} content={({ active, payload }) => active && payload?.length ? <div className="chart-tooltip"><div className="text-[10px] font-bold text-white">{payload[0]?.payload.name}</div><div className="mt-1 text-xs text-violet-200">{formatCompact(payload[0]?.value as number)} damage</div></div> : null} />
                        <Bar dataKey="damage" radius={[0, 5, 5, 0]} barSize={12}>
                          {chartData.map((entry) => <Bar key={entry.name} dataKey="damage" fill={entry.player ? '#a879ff' : entry.team === 'blue' ? '#54d6c0' : '#f07793'} />)}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>

              <div className="grid grid-cols-2 gap-5 max-lg:grid-cols-1">
                <Card>
                  <CardHeader><CardTitle>Your build</CardTitle><Gamepad2 size={15} className="text-violet-300" /></CardHeader>
                  <CardContent className="pt-3">
                    <div className="grid grid-cols-3 gap-2">
                      {match.itemNames.map((item, index) => (
                        <div key={`${item}-${index}`} className="rounded-xl border border-white/[0.055] bg-white/[0.018] p-2 text-center">
                          <div className="mx-auto flex h-8 w-8 items-center justify-center rounded-lg border border-gold/15 bg-gold/[0.07] text-[10px] font-bold text-gold">{item.slice(0, 1)}</div>
                          <div className="mt-1 line-clamp-2 text-[8px] leading-tight text-ghost">{item}</div>
                        </div>
                      ))}
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <div className="rounded-xl border border-white/[0.05] bg-black/20 p-2.5"><div className="text-[8px] uppercase tracking-wider text-ghost">Runes</div><div className="mt-1 text-[10px] font-semibold text-white">{match.runes.keystone}</div><div className="text-[9px] text-ghost">{match.runes.primaryTree} / {match.runes.secondaryTree}</div></div>
                      <div className="rounded-xl border border-white/[0.05] bg-black/20 p-2.5"><div className="text-[8px] uppercase tracking-wider text-ghost">Summoners</div><div className="mt-1 text-[10px] font-semibold text-white">{match.summonerSpells.join(' · ')}</div></div>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader><CardTitle>Key moments</CardTitle><Flag size={15} className="text-rose" /></CardHeader>
                  <CardContent className="space-y-2 pt-3">
                    {match.timeline.slice(0, 4).map((event, index) => (
                      <div key={`${event.minute}-${index}`} className="flex items-start gap-2.5">
                        <div className="mt-0.5 flex h-5 w-5 items-center justify-center rounded-md border border-white/[0.07] bg-white/[0.03] text-[8px] font-bold text-ghost">{event.minute}'</div>
                        <div><div className="text-[10px] font-semibold text-white">{event.title}</div><div className="text-[9px] leading-relaxed text-ghost">{event.description}</div></div>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="scoreboard">
              <Card>
                <CardHeader><div><CardTitle>Full scoreboard</CardTitle><p className="mt-1 text-[11px] text-ghost">Both teams. The violet bar marks you.</p></div><Badge tone="outline">Scoreboard</Badge></CardHeader>
                <CardContent className="pt-3">
                  <TeamTable title="Blue team" team="blue" participants={allies} you={player?.puuid ?? ''} />
                  <div className="my-4 flex items-center gap-3"><div className="h-px flex-1 bg-white/[0.055]" /><span className={cn('text-[10px] font-bold uppercase tracking-[0.16em]', match.win ? 'text-teal' : 'text-rose')}>{match.win ? 'Victory' : 'Defeat'}</span><div className="h-px flex-1 bg-white/[0.055]" /></div>
                  <TeamTable title="Red team" team="red" participants={enemies} you={player?.puuid ?? ''} />
                  
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="timeline">
              <Card>
                <CardHeader><div><CardTitle>Interactive timeline</CardTitle><p className="mt-1 text-[11px] text-ghost">Scrub the game. Events update to the selected minute. This is an application-owned viewer, not a Riot video replay.</p></div><Badge tone="violet">{selectedMinute}'</Badge></CardHeader>
                <CardContent className="pt-3">
                  <div className="rounded-xl border border-white/[0.06] bg-black/20 p-4">
                    <div className="flex items-center justify-between text-[9px] text-ghost"><span>0:00</span><span>{Math.round(maxMinute / 2)}:00</span><span>{maxMinute}:00</span></div>
                    <input type="range" min={0} max={maxMinute} value={selectedMinute} onChange={(event) => setMinute(Number(event.target.value))} className="mt-2 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/[0.08] accent-violet-500" />
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {[5, 10, 15, 20, 25, 30, 35].filter((value) => value <= maxMinute).map((value) => <button key={value} onClick={() => setMinute(value)} className={cn('rounded-md border px-2 py-1 text-[9px]', selectedMinute === value ? 'border-violet-400/30 bg-violet-500/12 text-violet-200' : 'border-white/[0.06] text-ghost hover:text-white')}>{value}:00</button>)}
                      <button onClick={() => setMinute(maxMinute)} className="ml-auto text-[9px] font-semibold text-violet-300">End of game</button>
                    </div>
                  </div>
                  <div className="relative mt-5 space-y-3 before:absolute before:bottom-2 before:left-[19px] before:top-2 before:w-px before:bg-white/[0.07]">
                    {match.timeline.map((event, index) => {
                      const visible = event.minute <= selectedMinute
                      return (
                        <div key={`${event.minute}-${event.title}-${index}`} className={cn('relative flex gap-3 transition', visible ? 'opacity-100' : 'opacity-25')}>
                          <div className={cn('relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border', event.team === 'blue' ? 'border-teal/15 bg-teal/[0.06] text-teal' : event.team === 'red' ? 'border-rose/15 bg-rose/[0.06] text-rose' : 'border-white/10 bg-white/[0.04] text-ghost')}>
                            {event.type === 'objective' ? <MapPin size={15} /> : event.type === 'fight' ? <Swords size={15} /> : event.type === 'death' ? <Crosshair size={15} /> : <Zap size={15} />}
                          </div>
                          <div className="flex-1 rounded-xl border border-white/[0.05] bg-white/[0.018] p-3">
                            <div className="flex items-center gap-2"><span className="text-[9px] font-mono text-ghost">{event.minute}:00</span><span className="text-[11px] font-bold text-white">{event.title}</span><Badge tone={event.team === 'blue' ? 'teal' : event.team === 'red' ? 'rose' : 'outline'} className="ml-auto">{event.team}</Badge></div>
                            <p className="mt-1 text-[10px] leading-relaxed text-ghost">{event.description}</p>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="review">
              <Card>
                <CardHeader><div><CardTitle>Review</CardTitle><p className="mt-1 text-[11px] text-ghost">Built from the scoreboard and timeline.</p></div><Badge tone="violet">Match data</Badge></CardHeader>
                <CardContent className="pt-3">
                  <div className="rounded-2xl border border-violet-400/15 bg-violet-500/[0.06] p-4">
                    <div className="text-[9px] font-bold uppercase tracking-[0.14em] text-violet-200">Headline</div>
                    <h3 className="mt-1 font-display text-lg font-extrabold tracking-tight text-white">{match.aiReview.headline}</h3>
                    <p className="mt-2 text-[11px] leading-relaxed text-mist">{match.aiReview.summary}</p>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-4 max-lg:grid-cols-1">
                    <div className="rounded-xl border border-teal/15 bg-teal/[0.035] p-3.5">
                      <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.12em] text-teal"><Shield size={11} /> Strengths</div>
                      <ul className="mt-2 space-y-1.5">{match.aiReview.strengths.map((item) => <li key={item} className="flex items-start gap-1.5 text-[10px] leading-relaxed text-mist"><span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-teal" />{item}</li>)}</ul>
                    </div>
                    <div className="rounded-xl border border-gold/15 bg-gold/[0.035] p-3.5">
                      <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.12em] text-gold"><Target size={11} /> Review points</div>
                      <ul className="mt-2 space-y-1.5">{match.aiReview.focusAreas.map((item) => <li key={item} className="flex items-start gap-1.5 text-[10px] leading-relaxed text-mist"><span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-gold" />{item}</li>)}</ul>
                    </div>
                  </div>
                  <div className="mt-4 rounded-xl border border-white/[0.06] bg-black/20 p-3.5">
                    <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.12em] text-ghost"><GitBranch size={11} /> Turning point</div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-mist">{match.aiReview.turningPoint}</p>
                  </div>
                  <div className="mt-4 flex justify-end">
                    <Button variant="subtle" size="sm" onClick={() => navigate('/analyst')}>Open match review <ChevronRight size={12} /></Button>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>

        <aside className="optional-panel space-y-4">
          <Card>
            <CardHeader><CardTitle>Game context</CardTitle><Clock3 size={15} className="text-ghost" /></CardHeader>
            <CardContent className="space-y-2.5 pt-3">
              <ContextRow label="Queue" value={queueLabel(match.queue)} />
              <ContextRow label="Game duration" value={formatDuration(match.gameDurationSeconds)} />
              <ContextRow label="Played" value={relativeTime(match.playedAt)} />
              <ContextRow label="Patch" value={match.patch} />
              <ContextRow label="Role" value={roleLabel(match.role)} />
              <ContextRow label="Result" value={match.win ? 'Victory' : 'Defeat'} tone={match.win ? 'teal' : 'rose'} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Team economy</CardTitle><Trophy size={15} className="text-gold" /></CardHeader>
            <CardContent className="pt-3">
              <div className="space-y-3">
                {(['blue', 'red'] as const).map((team) => {
                  const list = match.participants.filter((participant) => participant.team === team)
                  const gold = list.reduce((sum, participant) => sum + participant.gold, 0)
                  const kills = list.reduce((sum, participant) => sum + participant.kills, 0)
                  const total = match.participants.reduce((sum, participant) => sum + participant.gold, 0)
                  return (
                    <div key={team}>
                      <div className="flex items-center justify-between text-[10px]"><span className={team === 'blue' ? 'font-semibold text-teal' : 'font-semibold text-rose'}>{team === 'blue' ? 'Blue' : 'Red'} team</span><span className="text-white">{formatCompact(gold)} gold · {kills} kills</span></div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/[0.05]"><div className={cn('h-full rounded-full', team === 'blue' ? 'bg-teal' : 'bg-rose')} style={{ width: `${Math.round((gold / total) * 100)}%` }} /></div>
                    </div>
                  )
                })}
              </div>
              <div className="mt-4 flex items-center justify-between rounded-xl border border-white/[0.05] bg-black/20 px-2.5 py-2 text-[10px]"><span className="text-ghost">Your damage share</span><span className="font-bold text-violet-200">{match.damageShare}%</span></div>
            </CardContent>
          </Card>
          <Card className="border-violet-400/12 bg-gradient-to-br from-violet-500/[0.08] to-transparent">
            <CardContent className="p-4">
              <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.14em] text-violet-200"><Sparkles size={11} /> Viewer note</div>
              <p className="mt-2 text-[10px] leading-relaxed text-ghost">Timeline, scoreboard, and review come from cached match data.</p>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  )
}

function MetricPill({ label, value, icon: Icon }: { label: string; value: string; icon: React.ComponentType<{ size?: number }> }) {
  return <div className="rounded-xl border border-white/10 bg-black/25 px-3 py-2 backdrop-blur"><div className="flex items-center gap-1.5 text-[8px] uppercase tracking-[0.12em] text-ghost"><Icon size={10} />{label}</div><div className="mt-0.5 font-display text-sm font-bold text-white">{value}</div></div>
}

function TeamTable({ title, team, participants, you }: { title: string; team: 'blue' | 'red'; participants: Array<{ puuid: string; displayName: string; championId: string; championName: string; role: string; kills: number; deaths: number; assists: number; cs: number; gold: number; damage: number; visionScore: number; items: number[]; itemNames: string[]; isPlayer: boolean }>; you: string }) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between"><span className={cn('text-[10px] font-bold uppercase tracking-[0.14em]', team === 'blue' ? 'text-teal' : 'text-rose')}>{title}</span><span className="text-[9px] text-ghost">{participants.reduce((sum, p) => sum + p.kills, 0)} kills</span></div>
      <div className="space-y-1">
        {participants.map((participant) => {
          const champion = championById.get(participant.championId)
          const isYou = participant.puuid === you || participant.isPlayer
          return (
            <div key={participant.puuid} className={cn('grid grid-cols-[1fr_78px_48px_52px_52px_80px] items-center gap-2 rounded-lg border px-2 py-1.5 text-[10px]', isYou ? 'border-violet-400/20 bg-violet-500/[0.05]' : 'border-white/[0.045] bg-white/[0.012]')}>
              <div className="flex min-w-0 items-center gap-2">
                {champion ? <ChampionSquare champion={champion} className="h-7 w-7" /> : null}
                <div className="min-w-0"><div className="truncate font-semibold text-white">{participant.displayName}{isYou ? ' (you)' : ''}</div><div className="text-[8px] text-ghost">{roleLabel(participant.role as never)}</div></div>
              </div>
              <div className="font-mono text-white">{participant.kills}/{participant.deaths}/{participant.assists}</div>
              <div className="text-ghost">{participant.cs} <span className="hidden sm:inline">cs</span></div>
              <div className="text-ghost">{formatCompact(participant.gold)}</div>
              <div className="text-ghost">{formatCompact(participant.damage)}</div>
              <div className="flex items-center gap-1">{participant.itemNames.slice(0, 6).map((item, index) => <span key={`${item}-${index}`} title={item} className="flex h-5 w-5 items-center justify-center rounded border border-white/[0.06] bg-white/[0.03] text-[7px] text-ghost">{item.slice(0, 1)}</span>)}</div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function ContextRow({ label, value, tone }: { label: string; value: string; tone?: 'teal' | 'rose' }) {
  return <div className="flex items-center justify-between text-[10px]"><span className="text-ghost">{label}</span><span className={cn('font-semibold', tone === 'teal' ? 'text-teal' : tone === 'rose' ? 'text-rose' : 'text-mist')}>{value}</span></div>
}
