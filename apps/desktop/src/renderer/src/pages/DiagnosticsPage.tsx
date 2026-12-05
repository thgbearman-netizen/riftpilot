import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { format } from 'date-fns'
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clipboard,
  Copy,
  Database,
  EyeOff,
  Loader2,
  LockKeyhole,
  Radio,
  RefreshCw,
  Server,
  ShieldAlert,
  Terminal,
  WifiOff,
  XCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import type { DiagnosticEvent } from '@shared/types'
import { useAppStore } from '../store/app-store'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { Badge } from '../components/ui/Badge'
import { cn } from '../lib/utils'

export function DiagnosticsPage() {
  const appInfo = useAppStore((state) => state.appInfo)
  const server = useAppStore((state) => state.server)
  const bridge = useAppStore((state) => state.bridge)
  const realtime = useAppStore((state) => state.realtime)
  const setBridge = useAppStore((state) => state.setBridge)
  const setRealtime = useAppStore((state) => state.setRealtime)
  const [refreshing, setRefreshing] = useState(false)
  const [filter, setFilter] = useState<'all' | 'warning' | 'error'>('all')

  const { data: events, refetch } = useQuery({
    queryKey: ['diagnostic-events'],
    queryFn: () => window.riftpilot.bridge.events(200),
    refetchInterval: 5000,
  })

  const filtered = useMemo(() => {
    if (filter === 'all') return events ?? []
    if (filter === 'warning') return (events ?? []).filter((event) => event.level === 'warning' || event.level === 'error')
    return (events ?? []).filter((event) => event.level === 'error')
  }, [events, filter])

  const refresh = async () => {
    setRefreshing(true)
    try {
      const state = await window.riftpilot.bridge.refresh()
      setBridge(state)
      await refetch()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Diagnostics refresh failed')
    } finally {
      setRefreshing(false)
    }
  }

  const reconnect = async () => {
    try {
      await window.riftpilot.realtime.reconnect()
      setRealtime(await window.riftpilot.realtime.status())
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Reconnect failed')
    }
  }

  const copy = async () => {
    await window.riftpilot.bridge.copyDiagnostics()
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#ff8a8d]">System status</div>
          <h2 className="mt-1 font-display text-2xl font-black tracking-[-0.045em] text-white">Diagnostics</h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[#858da4]">
            Backend reachability, SSE state, local process detection, and adapter health.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => void refresh()} disabled={refreshing}>{refreshing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Refresh</Button>
          <Button variant="secondary" size="sm" onClick={() => void reconnect()}><Radio size={13} /> Reconnect SSE</Button>
          <Button variant="primary" size="sm" onClick={() => void copy()}><Copy size={13} /> Copy sanitized</Button>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-3 max-lg:grid-cols-2">
        <DiagStat label="Backend" value={bridge?.api.reachable ? `${bridge.api.latencyMs}ms` : 'Offline'} detail={bridge?.api.serverUrl ?? appInfo?.backendUrl ?? '—'} ok={Boolean(bridge?.api.reachable)} icon={Server} />
        <DiagStat label="Realtime SSE" value={bridge?.api.sseConnected ? 'Connected' : 'Disconnected'} detail={`${realtime?.reconnects ?? 0} reconnects · cursor ${realtime?.lastEventId ?? 0}`} ok={Boolean(bridge?.api.sseConnected)} icon={Radio} />
        <DiagStat label="Riot process" value={bridge?.process.riotClientDetected ? 'Detected' : 'Not detected'} detail={bridge?.process.checkedAt ? format(new Date(bridge.process.checkedAt), 'h:mm:ss a') : 'Not checked'} ok={Boolean(bridge?.process.riotClientDetected)} icon={Activity} neutral />
        <DiagStat label="Local session" value={bridge?.process.leagueClientDetected ? "Waiting" : "Offline"} detail="Local client detection" ok={Boolean(bridge?.process.leagueClientDetected)} icon={Activity} neutral />
      </div>

      <div className="grid grid-cols-[1fr_360px] gap-5 max-xl:grid-cols-1">
        <Card>
          <CardHeader className="border-b border-white/[0.055]"><div><CardTitle>Adapter health</CardTitle><p className="mt-1 text-[11px] text-[#7d869d]">Each adapter reports its current state.</p></div><Badge tone="outline">{bridge?.adapters.length ?? 0} adapters</Badge></CardHeader>
          <CardContent className="space-y-2 pt-3">
            {(bridge?.adapters ?? []).filter((adapter) => adapter.id !== 'official-riot-api').map((adapter) => (
              <div key={adapter.id} className="flex items-start gap-3 rounded-xl border border-white/[0.055] bg-white/[0.018] p-3">
                <span className={cn('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border', adapter.state === 'healthy' ? 'border-[#57e2c2]/20 bg-[#57e2c2]/10 text-[#57e2c2]' : adapter.state === 'error' ? 'border-[#ff5a5f]/20 bg-[#ff5a5f]/10 text-[#ff8a8d]' : 'border-white/[0.07] bg-white/[0.03] text-[#7d869d]')}>
                  {adapter.state === 'healthy' ? <CheckCircle2 size={14} /> : adapter.state === 'error' ? <XCircle size={14} /> : <AlertTriangle size={14} />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><span className="text-[11px] font-semibold text-white">{adapter.name}</span><Badge tone={adapter.state === 'healthy' ? 'teal' : adapter.state === 'error' ? 'rose' : 'outline'}>{adapter.state.replaceAll('_', ' ')}</Badge></div>
                  <p className="mt-1 text-[10px] leading-relaxed text-[#7d869d]">{adapter.detail}</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Local process</CardTitle><ShieldAlert size={15} className="text-[#ffc94a]" /></CardHeader>
            <CardContent className="space-y-2 pt-3">
              <EvidenceRow label="Riot Client" value={bridge?.process.riotClientDetected ? 'Process visible' : 'Not detected'} tone={bridge?.process.riotClientDetected ? 'teal' : 'neutral'} />
              <EvidenceRow label="League Client" value={bridge?.process.leagueClientDetected ? 'Process visible' : 'Not detected'} tone={bridge?.process.leagueClientDetected ? 'teal' : 'neutral'} />
              <EvidenceRow label="Install hints" value={bridge?.process.installHints.length ? bridge.process.installHints.join(', ') : 'None'} />
              <div className="rounded-xl border border-[#ffc94a]/15 bg-[#ffc94a]/[0.04] p-3 text-[10px] leading-relaxed text-[#858da4]">
                Local process detection refreshes automatically every 15 seconds.
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Service configuration</CardTitle><Terminal size={15} className="text-[#57e2c2]" /></CardHeader>
            <CardContent className="space-y-2 pt-3">
              <EvidenceRow label="Backend URL" value={appInfo?.backendUrl ?? 'Not available'} />
              <EvidenceRow label="Google OIDC" value={appInfo?.googleConfigured ? 'Configured' : 'Not configured'} tone={appInfo?.googleConfigured ? 'teal' : 'rose'} />
              <EvidenceRow label="Match feed" value="Waiting for local client" tone="neutral" />
              <EvidenceRow label="SSE heartbeat" value={server ? `${server.sseHeartbeatMs / 1000}s` : 'Unknown'} />
              <EvidenceRow label="Environment" value={server?.environment ?? 'unknown'} />
              <div className="flex items-start gap-2 rounded-xl border border-white/[0.05] bg-white/[0.015] p-3 text-[10px] leading-relaxed text-[#7d869d]"><EyeOff size={13} className="mt-0.5 shrink-0 text-[#57e2c2]" /> Secrets are redacted by construction. This page never receives access tokens or refresh tokens.</div>
            </CardContent>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader className="border-b border-white/[0.055]">
          <div><CardTitle>Event log</CardTitle><p className="mt-1 text-[11px] text-[#7d869d]">Recent connection and process events.</p></div>
          <div className="flex rounded-lg border border-white/[0.07] bg-black/20 p-0.5">{(['all', 'warning', 'error'] as const).map((item) => <button key={item} onClick={() => setFilter(item)} className={cn('rounded px-2.5 py-1 text-[9px] font-bold capitalize', filter === item ? 'bg-white/[0.08] text-white' : 'text-[#7d869d]')}>{item}</button>)}</div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="max-h-[380px] overflow-y-auto scrollbar-thin">
            {filtered.length ? filtered.map((event) => <EventRow key={event.id} event={event} />) : <div className="flex flex-col items-center gap-2 px-6 py-12 text-center"><WifiOff size={22} className="text-[#626b82]" /><div className="text-xs font-semibold text-[#9ba3b8]">No diagnostic events yet</div><div className="text-[10px] text-[#626b82]">Refresh to check the backend and local process state.</div></div>}
          </div>
        </CardContent>
      </Card>

      <div className="flex items-center justify-between rounded-2xl border border-white/[0.06] bg-white/[0.015] px-4 py-3 text-[10px] text-[#7d869d]">
        <div className="flex items-center gap-2"><Clipboard size={13} className="text-[#ff8a8d]" /> Sanitized diagnostics can be copied without tokens or client credentials.</div>
        <button onClick={() => void copy()} className="font-semibold text-[#ff8a8d] hover:text-[#ffb1a8]">Copy now →</button>
      </div>
    </div>
  )
}

function DiagStat({ label, value, detail, ok, icon: Icon, neutral }: { label: string; value: string; detail: string; ok: boolean; icon: React.ComponentType<{ size?: number; className?: string }>; neutral?: boolean }) {
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-[#11182a] p-4">
      <div className="flex items-center justify-between"><span className="text-[9px] font-bold uppercase tracking-[0.14em] text-[#7d869d]">{label}</span><Icon size={14} className={neutral ? (ok ? 'text-[#ffc94a]' : 'text-[#7d869d]') : ok ? 'text-[#57e2c2]' : 'text-[#ff8a8d]'} /></div>
      <div className="mt-2 font-display text-xl font-extrabold tracking-tight text-white">{value}</div>
      <div className="mt-0.5 truncate text-[9px] text-[#7d869d]">{detail}</div>
    </div>
  )
}

function EvidenceRow({ label, value, tone }: { label: string; value: string; tone?: 'teal' | 'rose' | 'neutral' }) {
  return <div className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.05] bg-white/[0.015] px-2.5 py-2 text-[10px]"><span className="shrink-0 text-[#7d869d]">{label}</span><span className={cn('truncate text-right font-medium', tone === 'teal' ? 'text-[#57e2c2]' : tone === 'rose' ? 'text-[#ff8a8d]' : 'text-[#9ba3b8]')}>{value}</span></div>
}

function EventRow({ event }: { event: DiagnosticEvent }) {
  return (
    <div className="flex items-start gap-3 border-b border-white/[0.04] px-4 py-2.5 last:border-0">
      <span className={cn('mt-1 h-2 w-2 shrink-0 rounded-full', event.level === 'error' ? 'bg-[#ff5a5f]' : event.level === 'warning' ? 'bg-[#ffc94a]' : event.level === 'success' ? 'bg-[#57e2c2]' : 'bg-[#68718a]')} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2"><span className="font-mono text-[9px] text-[#626b82]">{format(new Date(event.timestamp), 'HH:mm:ss')}</span><span className="text-[10px] font-semibold text-[#a8adc2]">{event.type}</span><span className="text-[10px] text-[#7d869d]">{event.message}</span></div>
      </div>
    </div>
  )
}
