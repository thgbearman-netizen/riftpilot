import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Loader2, RefreshCw, Send, Target, TrendingUp, Trophy, ShieldCheck } from 'lucide-react'
import type { AnalystReport, Match } from '@shared/types'
import { computePerformance } from '@shared/analytics'
import { useActiveAccount } from '../store/app-store'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { Badge } from '../components/ui/Badge'
import { TrendChart } from '../components/rift/TrendChart'
import { StatCard } from '../components/rift/StatCard'
import { NoRiotIdentity } from '../components/rift/NoRiotIdentity'
import { getErrorMessage, relativeTime } from '../lib/utils'
import { useNavigate } from 'react-router-dom'

interface ChatMessage {
  role: 'user' | 'analyst'
  body: string
}

export function AnalystPage() {
  const navigate = useNavigate()
  const active = useActiveAccount()
  const [question, setQuestion] = useState('')
  const [chat, setChat] = useState<ChatMessage[]>([])
  const [asking, setAsking] = useState(false)

  const { data: report, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['analyst-report', active?.id],
    queryFn: () => window.riftpilot.analysis.report(active!.id, 'detailed'),
    enabled: Boolean(active),
  })
  const { data: matchesResponse } = useQuery({
    queryKey: ['matches', active?.id, 10],
    queryFn: () => window.riftpilot.riot.matches(active!.id, 10, 0),
    enabled: Boolean(active),
  })
  const matches: Match[] = matchesResponse?.matches ?? []
  const stats = useMemo(() => computePerformance(matches), [matches])

  if (!active) return <NoRiotIdentity title="Link a Riot identity to generate a real report" />

  const ask = async (event: React.FormEvent) => {
    event.preventDefault()
    const trimmed = question.trim()
    if (!trimmed || asking) return
    setChat((current) => [...current, { role: 'user', body: trimmed }])
    setQuestion('')
    setAsking(true)
    try {
      const response = await window.riftpilot.analysis.ask(active.id, trimmed)
      setChat((current) => [...current, { role: 'analyst', body: response.answer }])
    } catch (error) {
      setChat((current) => [...current, { role: 'analyst', body: getErrorMessage(error) }])
    } finally {
      setAsking(false)
    }
  }

  if (isLoading) {
    return <div className="flex h-[60vh] items-center justify-center"><Loader2 size={22} className="animate-spin text-[#ff8a8d]" /></div>
  }

  const empty = !report || report.sampleSize === 0

  return (
    <div className="space-y-5">
      <div className="relative overflow-hidden rounded-3xl border-2 border-white/[0.08] bg-[#11182a] p-6">
        <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-[#ff5a5f]/15 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-5">
          <div>
            <div className="flex items-center gap-2"><Badge tone="violet">Match review</Badge><Badge tone="outline">{report?.sampleSize ?? 0} matches</Badge></div>
            <h1 className="mt-3 font-display text-3xl font-black tracking-[-0.05em] text-white">Your last ten matches, <span className="text-[#ff8a8d]">reviewed.</span></h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#939bb2]">
              Built from cached match data. Death reasons, voice comms, and unseen draft picks are not inferred.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={() => void refetch()} disabled={isFetching}><RefreshCw size={13} className={isFetching ? 'animate-spin' : ''} /> Refresh</Button>
              <Button variant="ghost" size="sm" onClick={() => navigate('/matches')}>Review matches <ArrowRight size={12} /></Button>
            </div>
          </div>
          <div className="flex items-center gap-4 rounded-2xl border border-[#ffc94a]/20 bg-[#ffc94a]/[0.06] px-5 py-4">
            <div className="font-display text-5xl font-black tracking-[-0.08em] text-[#ffd979]">{report?.grade ?? '—'}</div>
            <div><div className="text-[9px] font-bold uppercase tracking-[0.14em] text-[#ffc94a]">Grade</div><div className="mt-1 text-[10px] text-[#858da4]">{report?.headline ?? 'Awaiting data'}</div></div>
          </div>
        </div>
      </div>

      {empty ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <Trophy size={26} className="text-[#ffc94a]" />
            <h2 className="mt-3 font-display text-lg font-bold text-white">No cached matches</h2>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-[#7d869d]">Sync your Riot account to build a review.</p>
            <Button variant="primary" size="sm" className="mt-4" onClick={() => navigate('/riot')}>Open Riot overview</Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-4 gap-3 max-lg:grid-cols-2">
          <StatCard label="Win rate" value={`${stats.winRate}%`} detail={`${stats.wins}W · ${stats.losses}L`} icon={Trophy} tone="teal" />
          <StatCard label="KDA" value={stats.kda.toFixed(2)} detail={`${stats.avgKills} / ${stats.avgDeaths} / ${stats.avgAssists}`} icon={TrendingUp} tone="violet" />
          <StatCard label="CS / min" value={String(stats.avgCsPerMin)} detail={`${stats.consistency}% consistency`} icon={Target} tone="gold" />
          <StatCard label="Last game" value={matches[0] ? relativeTime(matches[0].playedAt) : '—'} detail={`${matches.length} cached`} icon={ShieldCheck} tone="rose" />
        </div>
      )}

      {!empty && report ? (
        <div className="grid grid-cols-[1.4fr_0.6fr] gap-5 max-xl:grid-cols-1">
          <div className="space-y-5">
            <Card>
              <CardHeader><div><CardTitle>Review</CardTitle><p className="mt-1 text-[11px] text-[#7d869d]">Last ten cached games.</p></div><Badge tone="violet">Cached data</Badge></CardHeader>
              <CardContent className="space-y-4 pt-3">
                <p className="text-sm leading-relaxed text-[#a8adc2]">{report.summary}</p>
                <div className="h-[190px]"><TrendChart stats={stats} /></div>
                <div className="grid grid-cols-2 gap-3">
                  <InsightList title="What is working" items={report.strengths.map((item) => `${item.title} — ${item.detail}`)} tone="teal" />
                  <InsightList title="What to review" items={report.focusAreas.map((item) => `${item.title} — ${item.detail}`)} tone="gold" />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle>Questions</CardTitle></CardHeader>
              <CardContent className="space-y-3 pt-3">
                <div className="max-h-[330px] space-y-2 overflow-y-auto scrollbar-thin">
                  <div className="rounded-2xl rounded-bl-md border border-white/[0.06] bg-white/[0.03] p-3 text-[11px] leading-relaxed text-[#a8adc2]">
                    {report.trendNarrative} Topics: deaths, farm, champion pool, vision, consistency.
                  </div>
                  {chat.map((message, index) => (
                    <div key={`${message.role}-${index}`} className={`rounded-2xl p-3 text-[11px] leading-relaxed ${message.role === 'user' ? 'ml-12 rounded-br-md border border-[#ff5a5f]/20 bg-[#ff5a5f]/10 text-white' : 'mr-12 rounded-bl-md border border-white/[0.06] bg-white/[0.03] text-[#a8adc2]'}`}>{message.body}</div>
                  ))}
                  {asking ? <div className="flex items-center gap-2 text-[10px] text-[#7d869d]"><Loader2 size={12} className="animate-spin" /> Checking matches…</div> : null}
                </div>
                <form onSubmit={ask} className="flex gap-2">
                  <input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask about these matches" className="h-10 flex-1 rounded-xl border border-white/[0.08] bg-black/20 px-3 text-xs text-white outline-none placeholder:text-[#626b82] focus:border-[#ff5a5f]/40" />
                  <Button type="submit" variant="primary" disabled={asking || !question.trim()}><Send size={13} /></Button>
                </form>
              </CardContent>
            </Card>
          </div>

          <aside className="space-y-4">
            <Card>
              <CardHeader><CardTitle>Champion picks</CardTitle><Trophy size={15} className="text-[#ffc94a]" /></CardHeader>
              <CardContent className="space-y-2 pt-3">
                {report.championPicks.map((pick) => (
                  <div key={pick.champion} className="rounded-xl border border-white/[0.055] bg-white/[0.02] p-3">
                    <div className="flex items-center justify-between"><span className="text-[11px] font-bold text-white">{pick.champion}</span><Badge tone="outline">{pick.verdict}</Badge></div>
                    <p className="mt-1 text-[9px] leading-relaxed text-[#7d869d]">{pick.reason}</p>
                  </div>
                ))}
                {!report.championPicks.length ? <div className="text-[10px] text-[#7d869d]">Not enough champion games for a verdict.</div> : null}
              </CardContent>
            </Card>
          </aside>
        </div>
      ) : null}
    </div>
  )
}

function InsightList({ title, items, tone }: { title: string; items: string[]; tone: 'teal' | 'gold' }) {
  return (
    <div className={`rounded-xl border p-3 ${tone === 'teal' ? 'border-[#57e2c2]/15 bg-[#57e2c2]/[0.03]' : 'border-[#ffc94a]/15 bg-[#ffc94a]/[0.03]'}`}>
      <div className={`text-[9px] font-bold uppercase tracking-[0.12em] ${tone === 'teal' ? 'text-[#57e2c2]' : 'text-[#ffc94a]'}`}>{title}</div>
      <ul className="mt-2 space-y-1.5">{items.slice(0, 3).map((item) => <li key={item} className="flex items-start gap-1.5 text-[10px] leading-relaxed text-[#858da4]"><span className={`mt-1.5 h-1 w-1 shrink-0 rounded-full ${tone === 'teal' ? 'bg-[#57e2c2]' : 'bg-[#ffc94a]'}`} />{item}</li>)}</ul>
    </div>
  )
}
