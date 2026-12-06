import { useQuery } from '@tanstack/react-query'
import { Activity, CalendarClock, Crown, Gamepad2, Loader2, RefreshCw, ShieldCheck, Sparkles, Swords } from 'lucide-react'
import type { LcuMatch, LcuSnapshot } from '@shared/types'
import { championById } from '@shared/champions'
import { useAppStore } from '../store/app-store'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card'
import { relativeTime, formatDuration } from '../lib/utils'

const QUEUES: Record<number, string> = { 420: 'Ranked Solo', 440: 'Ranked Flex', 400: 'Normal', 430: 'Normal', 450: 'ARAM', 1700: 'Arena', 0: 'Custom' }
function queueName(queueId: number): string { return QUEUES[queueId] ?? 'League game' }
function titleCase(value: string): string { return value ? value.charAt(0) + value.slice(1).toLowerCase() : '' }
function championFor(championId: number) { return [...championById.values()].find((champion) => champion.key === championId) }
function championArt(championId: number): string | null { return championFor(championId)?.squareUrl ?? null }

export function ClientPage() {
  const bridge = useAppStore((state) => state.bridge)
  const gameData = useAppStore((state) => state.gameData)
  const { data, isLoading, refetch } = useQuery<LcuSnapshot>({
    queryKey: ['lcu-snapshot'],
    queryFn: () => window.riftpilot.lcu.snapshot(),
    refetchInterval: 12000,
    retry: 5,
    retryDelay: 800,
  })
  const update = data?.update ?? bridge?.update
  const summoner = data?.summoner
  const rank = data?.rank
  const topMastery = data?.mastery[0] ? (gameData?.champions.find((champion) => champion.key === data.mastery[0]!.championId) ?? championFor(data.mastery[0].championId)) : null

  return (
    <div className="space-y-5">
      {update?.state === 'updating' && update.progress !== null ? (
        <section className="relative overflow-hidden rounded-2xl border border-[#ffc94a]/15 bg-[#ffc94a]/[0.035] p-4">
          <div className="relative flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#ffd979]">League of Legends update</div>
              <div className="mt-1 text-[13px] font-semibold text-white">Your client is getting ready in the background.</div>
              <p className="mt-0.5 text-[10px] text-[#b6ab8f]">RiftPilot is watching the install. You can keep using the app.</p>
            </div>
            <div className="font-display text-[24px] font-black tracking-[-0.04em] text-[#ffd979]">{Math.round(update.progress)}%</div>
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.06]"><div className="h-full rounded-full bg-gradient-to-r from-[#ffc94a] to-[#ff8a8d] transition-[width] duration-700" style={{ width: `${update.progress}%` }} /></div>
        </section>
      ) : null}

      <section className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-[#0e1728]">
        <div className="absolute inset-0 bg-cover bg-[center_28%] opacity-[0.16]" style={topMastery?.splashUrl ? { backgroundImage: `url(${topMastery.splashUrl})` } : undefined} />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0b1220] via-[#0e1728]/95 to-[#0e1728]/55" />
        <div className="relative flex flex-wrap items-center gap-5 p-6">
          <div className="relative h-[86px] w-[86px] shrink-0 overflow-hidden rounded-[18px] border border-white/[0.14] bg-[#1a2336] shadow-[0_20px_50px_-25px_rgba(0,0,0,0.9)]">
            {topMastery?.squareUrl ? <img src={topMastery.squareUrl} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full w-full items-center justify-center"><Crown size={30} className="text-[#ffc94a]" /></div>}
            <span className="absolute inset-x-0 bottom-0 bg-black/55 py-0.5 text-center text-[9px] font-bold text-white">{summoner?.level ?? '—'}</span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2"><Badge tone={summoner ? 'teal' : 'outline'}>{summoner ? 'Session live' : 'Waiting for client'}</Badge>{data?.region ? <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7d869d]">{data.region}</span> : null}</div>
            <h1 className="mt-2 font-display text-3xl font-black tracking-[-0.055em] text-white">{summoner ? `${summoner.gameName}${summoner.tagLine ? `#${summoner.tagLine}` : ''}` : 'Make your next game count.'}</h1>
            <p className="mt-1 max-w-xl text-[12px] leading-relaxed text-[#a8adc2]">{summoner ? `Level ${summoner.level}${rank ? ` · ${titleCase(rank.tier)} ${rank.division}` : ''} · ${data?.ownedChampions ?? 0} champions owned` : 'Open League of Legends to bring your profile, champions, and recent games into RiftPilot.'}</p>
          </div>
          <Button variant="secondary" onClick={() => void refetch()} disabled={isLoading}>{isLoading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Refresh</Button>
        </div>
      </section>

      {summoner ? (
        <>
          <div className="grid grid-cols-4 gap-3 max-xl:grid-cols-2 max-sm:grid-cols-1">
            <GamingStat label="Current rank" value={rank ? `${titleCase(rank.tier)} ${rank.division}` : 'Unranked'} detail={rank ? `${rank.leaguePoints} LP · ${rank.wins}W ${rank.losses}L` : 'Play a ranked game'} icon={<Crown size={15} />} tone="gold" />
            <GamingStat label="Top mastery" value={topMastery?.name ?? '—'} detail={data?.mastery[0] ? `${data.mastery[0].points.toLocaleString()} points` : 'No mastery yet'} icon={<Sparkles size={15} />} tone="violet" />
            <GamingStat label="Champions" value={String(data?.ownedChampions ?? 0)} detail="Owned in your collection" icon={<Gamepad2 size={15} />} tone="teal" />
            <GamingStat label="Wallet" value={data?.currencies.rp !== null && data?.currencies.rp !== undefined ? `${data.currencies.rp} RP` : '—'} detail={data?.currencies.blueEssence !== null && data?.currencies.blueEssence !== undefined ? `${data.currencies.blueEssence} blue essence` : 'Ready for the next unlock'} icon={<ShieldCheck size={15} />} tone="coral" />
          </div>

          <div className="grid grid-cols-[1.25fr_0.75fr] gap-5 max-xl:grid-cols-1">
            <Card>
              <CardHeader><div><CardTitle>Recent games</CardTitle><p className="mt-1 text-[11px] text-[#8b94ab]">Your latest League sessions.</p></div><CalendarClock size={16} className="text-[#57e2c2]" /></CardHeader>
              <CardContent className="pt-3">
                {data?.matches.length ? <div className="space-y-1.5">{data.matches.map((match) => <MatchRow key={match.gameId} match={match} />)}</div> : <div className="rounded-xl border border-dashed border-white/[0.08] px-4 py-8 text-center text-[11px] text-[#8b94ab]">Your recent games will appear here after your next match.</div>}
              </CardContent>
            </Card>

            <Card>
              <CardHeader><div><CardTitle>Champion focus</CardTitle><p className="mt-1 text-[11px] text-[#8b94ab]">The champions you know best.</p></div><Swords size={16} className="text-[#ff8a8d]" /></CardHeader>
              <CardContent className="space-y-2 pt-3">
                {data?.mastery.slice(0, 4).map((entry, index) => {
                  const champion = championFor(entry.championId)
                  return <div key={entry.championId} className="flex items-center gap-3 rounded-xl border border-white/[0.055] bg-white/[0.018] p-2.5">
                    <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-white/[0.05]">{championArt(entry.championId) ? <img src={championArt(entry.championId)!} alt="" className="h-full w-full object-cover" /> : null}</div>
                    <div className="min-w-0 flex-1"><div className="truncate text-[11px] font-semibold text-white">{champion?.name ?? `Champion ${entry.championId}`}</div><div className="mt-0.5 text-[9px] text-[#7d869d]">{entry.points.toLocaleString()} mastery points</div></div>
                    <div className="text-right"><div className="text-[10px] font-bold text-[#57e2c2]">M{entry.level}</div><div className="text-[8px] text-[#7d869d]">{entry.highestGrade || `#${index + 1}`}</div></div>
                  </div>
                })}
                {!data?.mastery.length ? <div className="rounded-xl border border-dashed border-white/[0.08] px-4 py-8 text-center text-[11px] text-[#8b94ab]">Play a game to start your champion story.</div> : null}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader><div><CardTitle>Client pulse</CardTitle><p className="mt-1 text-[11px] text-[#8b94ab]">Everything local, nothing technical.</p></div><Activity size={16} className="text-[#57e2c2]" /></CardHeader>
            <CardContent className="grid grid-cols-3 gap-2 pt-3 max-sm:grid-cols-1">
              <Pulse label="Riot Client" value={bridge?.process.riotClientDetected ? 'Running' : 'Closed'} active={Boolean(bridge?.process.riotClientDetected)} />
              <Pulse label="League Client" value={data?.connected ? 'Signed in' : 'Waiting'} active={Boolean(data?.connected)} />
              <Pulse label="Gameflow" value={data?.phase === 'None' ? 'Ready' : data?.phase ?? 'Ready'} active />
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardHeader><div><CardTitle>Open your League client</CardTitle><p className="mt-1 text-[11px] text-[#8b94ab]">Your profile will appear here as soon as you sign in.</p></div><Gamepad2 size={16} className="text-[#57e2c2]" /></CardHeader>
          <CardContent className="space-y-2 pt-3">
            <Step number="01" text="Open the Riot Client and sign in." />
            <Step number="02" text="Open League of Legends from your Riot library." />
            <Step number="03" text="Come back here. RiftPilot will find your session automatically." />
          </CardContent>
        </Card>
      )}
    </div>
  )
}

function GamingStat({ label, value, detail, icon, tone }: { label: string; value: string; detail: string; icon: React.ReactNode; tone: 'gold' | 'violet' | 'teal' | 'coral' }) {
  const colors = { gold: 'text-[#ffd979] bg-[#ffc94a]/10 border-[#ffc94a]/12', violet: 'text-[#c6b4ff] bg-[#a78bfa]/10 border-[#a78bfa]/12', teal: 'text-[#7cf0d4] bg-[#57e2c2]/10 border-[#57e2c2]/12', coral: 'text-[#ff9b9e] bg-[#ff5a5f]/10 border-[#ff5a5f]/12' }
  return <div className="rounded-2xl border border-white/[0.07] bg-[#101827] p-4"><div className={`inline-flex rounded-lg border p-1.5 ${colors[tone]}`}>{icon}</div><div className="mt-3 text-[15px] font-bold text-white">{value}</div><div className="mt-0.5 text-[10px] text-[#8b94ab]">{label} · {detail}</div></div>
}

function MatchRow({ match }: { match: LcuMatch }) {
  const champion = championFor(match.championId)
  return <div className="flex items-center gap-3 rounded-xl border border-white/[0.05] bg-white/[0.012] p-2.5">
    <div className={`h-10 w-10 shrink-0 overflow-hidden rounded-lg border ${match.win ? 'border-[#57e2c2]/25' : 'border-[#ff5a5f]/25'} bg-white/[0.04]`}>{championArt(match.championId) ? <img src={championArt(match.championId)!} alt="" className="h-full w-full object-cover" /> : null}</div>
    <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><span className="text-[11px] font-semibold text-white">{champion?.name ?? 'Unknown champion'}</span><span className={`text-[9px] font-bold ${match.win ? 'text-[#57e2c2]' : 'text-[#ff8a8d]'}`}>{match.win ? 'WIN' : 'LOSS'}</span></div><div className="mt-0.5 text-[9px] text-[#7d869d]">{queueName(match.queueId)} · {formatDuration(match.durationSeconds)}</div></div>
    <div className="text-right"><div className="font-mono text-[11px] text-white">{match.kills}/{match.deaths}/{match.assists}</div><div className="text-[8px] text-[#7d869d]">{match.playedAt ? relativeTime(match.playedAt) : ''}</div></div>
  </div>
}

function Pulse({ label, value, active }: { label: string; value: string; active: boolean }) {
  return <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.05] bg-white/[0.012] px-3 py-2.5"><span className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-[#57e2c2]' : 'bg-[#596176]'}`} /><div><div className="text-[9px] uppercase tracking-[0.12em] text-[#7d869d]">{label}</div><div className="mt-0.5 text-[11px] font-semibold text-white">{value}</div></div></div>
}

function Step({ number, text }: { number: string; text: string }) {
  return <div className="flex items-center gap-3 rounded-xl border border-white/[0.05] bg-white/[0.012] px-3 py-3"><span className="font-mono text-[10px] text-[#57e2c2]">{number}</span><span className="text-[11px] text-[#a8adc2]">{text}</span></div>
}
