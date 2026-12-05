import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Activity, Gamepad2, Loader2, LockKeyhole, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '../store/app-store'
import { Badge } from '../components/ui/Badge'
import { StatusDot } from '../components/ui/StatusDot'
import { Button } from '../components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card'
import { format } from 'date-fns'

export function ClientPage() {
  const bridge = useAppStore((state) => state.bridge)
  const setBridge = useAppStore((state) => state.setBridge)
  const [refreshing, setRefreshing] = useState(false)
  const { data: events, refetch } = useQuery({
    queryKey: ['client-events'],
    queryFn: () => window.riftpilot.bridge.events(80),
    refetchInterval: 5000,
  })

  const refresh = async () => {
    setRefreshing(true)
    try {
      const state = await window.riftpilot.bridge.refresh()
      setBridge(state)
      await refetch()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Refresh failed')
    } finally {
      setRefreshing(false)
    }
  }

  const detected = Boolean(bridge?.process.riotClientDetected || bridge?.process.leagueClientDetected)

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-[#11182a] p-6">
        <div className="absolute -right-10 -top-16 h-56 w-56 rounded-full bg-[#57e2c2]/10 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <Badge tone={detected ? 'teal' : 'outline'}>{detected ? 'Local process detected' : 'No local process'}</Badge>
            <h1 className="mt-3 font-display text-3xl font-black tracking-[-0.055em] text-white">Game client status</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#a8adc2]">
              Riot Client, League Client, backend, and live feed.
            </p>
          </div>
          <Button variant="secondary" onClick={() => void refresh()} disabled={refreshing}>{refreshing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Refresh detection</Button>
        </div>
      </section>

      <Card>
        <CardHeader><div><CardTitle>System state</CardTitle><p className="mt-1 text-[11px] text-[#8b94ab]">Local client, backend, and live feed in one place.</p></div><Activity size={16} className="text-[#57e2c2]" /></CardHeader>
        <CardContent className="divide-y divide-white/[0.055] pt-1">
          <StatusLine label="Riot Client" detail={bridge?.process.riotClientDetected ? "Process visible" : "Not running"} tone={bridge?.process.riotClientDetected ? "ok" : "off"} />
          <StatusLine label="League Client" detail={bridge?.process.leagueClientDetected ? "Process visible" : "Not running"} tone={bridge?.process.leagueClientDetected ? "ok" : "off"} />
          <StatusLine label="Backend" detail={bridge?.api.reachable ? `${bridge.api.latencyMs}ms response` : "Unreachable"} tone={bridge?.api.reachable ? "ok" : "error"} />
          <StatusLine label="Live feed" detail={bridge?.api.sseConnected ? "Connected" : "Reconnecting"} tone={bridge?.api.sseConnected ? "ok" : "waiting"} pulse={Boolean(bridge?.api.sseConnected)} />
        </CardContent>
      </Card>

      <div className="grid grid-cols-[1.1fr_0.9fr] gap-5 max-xl:grid-cols-1">
        <Card>
          <CardHeader><div><CardTitle>Detected clients</CardTitle><p className="mt-1 text-[11px] text-[#7d869d]">Process names and local install hints.</p></div><Gamepad2 size={16} className="text-[#57e2c2]" /></CardHeader>
          <CardContent className="space-y-3 pt-3">
            <Row label="Platform" value={bridge?.process.platform ?? 'unknown'} />
            <Row label="Last check" value={bridge?.process.checkedAt ? format(new Date(bridge.process.checkedAt), 'h:mm:ss a') : 'Not checked'} />
            <Row label="Processes" value={bridge?.process.processes.length ? bridge.process.processes.join(', ') : 'None visible'} />
            <Row label="Install hints" value={bridge?.process.installHints.length ? bridge.process.installHints.join(', ') : 'None'} />
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.018] p-3 text-[10px] leading-relaxed text-[#858da4]">
              <div className="flex items-center gap-1.5 font-bold uppercase tracking-[0.12em] text-[#57e2c2]"><Activity size={11} /> Match feed</div>
              <p className="mt-1">{detected ? 'Rift Client is running. No live match session is attached yet.' : 'Start Riot Client to enable local session checks.'}</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><div><CardTitle>Adapters</CardTitle><p className="mt-1 text-[11px] text-[#7d869d]">Every adapter reports its real state.</p></div><Activity size={16} className="text-[#ff8a8d]" /></CardHeader>
          <CardContent className="space-y-2 pt-3">
            {(bridge?.adapters ?? []).filter((adapter) => adapter.id !== 'official-riot-api').map((adapter) => (
              <div key={adapter.id} className="rounded-xl border border-white/[0.055] bg-white/[0.018] p-3">
                <div className="flex items-center justify-between gap-2"><span className="text-[11px] font-semibold text-white">{adapter.name}</span><Badge tone={adapter.state === 'healthy' ? 'teal' : adapter.state === 'error' ? 'rose' : 'outline'}>{adapter.state.replaceAll('_', ' ')}</Badge></div>
                <p className="mt-1 text-[10px] leading-relaxed text-[#7d869d]">{adapter.detail}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><div><CardTitle>Recent events</CardTitle><p className="mt-1 text-[11px] text-[#7d869d]">Client and API events.</p></div><LockKeyhole size={15} className="text-[#57e2c2]" /></CardHeader>
        <CardContent className="max-h-72 space-y-1 overflow-y-auto pt-3">
          {(events ?? []).length ? (events ?? []).map((event) => (
            <div key={event.id} className="flex items-start gap-2 rounded-lg border border-white/[0.04] bg-white/[0.012] px-2.5 py-2">
              <span className={event.level === 'error' ? 'mt-1 h-1.5 w-1.5 rounded-full bg-[#ff5a5f]' : event.level === 'success' ? 'mt-1 h-1.5 w-1.5 rounded-full bg-[#57e2c2]' : 'mt-1 h-1.5 w-1.5 rounded-full bg-[#68718a]'} />
              <span className="font-mono text-[9px] text-[#626b82]">{format(new Date(event.timestamp), 'HH:mm:ss')}</span>
              <span className="text-[10px] text-[#a8adc2]">{event.message}</span>
            </div>
          )) : <div className="py-8 text-center text-[11px] text-[#7d869d]">No events yet. Refresh detection to check the local client.</div>}
        </CardContent>
      </Card>
    </div>
  )
}

function StatusLine({ label, detail, tone, pulse = false }: { label: string; detail: string; tone: 'ok' | 'waiting' | 'off' | 'error'; pulse?: boolean }) {
  return <div className="flex items-center gap-3 py-3"><StatusDot tone={tone} pulse={pulse} /><div className="min-w-0 flex-1"><div className="text-[12px] font-semibold text-white">{label}</div><div className="mt-0.5 text-[10px] text-[#8b94ab]">{detail}</div></div><span className="text-[10px] capitalize text-[#8b94ab]">{tone === 'ok' ? 'Healthy' : tone === 'waiting' ? 'Waiting' : tone === 'error' ? 'Offline' : 'Off'}</span></div>
}

function Row({ label, value }: { label: string; value: string }) {
  return <div className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.05] bg-white/[0.015] px-2.5 py-2 text-[10px]"><span className="shrink-0 text-[#7d869d]">{label}</span><span className="truncate text-right font-medium text-[#9ba3b8]">{value}</span></div>
}
