import { useState } from 'react'
import { Gamepad2, Loader2, RefreshCw, ShieldCheck, Sparkles, Wifi } from 'lucide-react'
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

  const refresh = async () => {
    setRefreshing(true)
    try {
      const state = await window.riftpilot.bridge.refresh()
      setBridge(state)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not check the client.')
    } finally {
      setRefreshing(false)
    }
  }

  const riot = Boolean(bridge?.process.riotClientDetected)
  const league = Boolean(bridge?.process.leagueClientDetected)
  const detected = riot || league
  const checked = bridge?.process.checkedAt ? format(new Date(bridge.process.checkedAt), 'h:mm a') : 'Not checked yet'

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-[#11182a] p-6">
        <div className="absolute -right-10 -top-16 h-56 w-56 rounded-full bg-[#57e2c2]/10 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <Badge tone={detected ? 'teal' : 'outline'}>{detected ? 'Client found' : 'Waiting for your client'}</Badge>
            <h1 className="mt-3 font-display text-3xl font-black tracking-[-0.055em] text-white">Your game, connected.</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#a8adc2]">
              RiftPilot watches the Riot Client on this device so your session details are ready when you are.
            </p>
          </div>
          <Button variant="secondary" onClick={() => void refresh()} disabled={refreshing}>
            {refreshing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Check again
          </Button>
        </div>
      </section>

      {bridge?.update?.state === 'updating' && bridge.update.progress !== null ? (
        <section className="relative overflow-hidden rounded-2xl border border-[#ffc94a]/15 bg-[#ffc94a]/[0.035] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#ffd979]">League of Legends update</div>
              <div className="mt-1 text-[13px] font-semibold text-white">Your client is updating in the background.</div>
              <p className="mt-0.5 text-[10px] text-[#b6ab8f]">RiftPilot keeps watching it. You can keep using the app.</p>
            </div>
            <div className="text-[22px] font-display font-black tracking-[-0.04em] text-[#ffd979]">{Math.round(bridge.update.progress)}%</div>
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.06]"><div className="h-full rounded-full bg-gradient-to-r from-[#ffc94a] to-[#ff8a8d] transition-[width] duration-500" style={{ width: `${bridge.update.progress}%` }} /></div>
        </section>
      ) : null}

      <div className="grid grid-cols-3 gap-3 max-lg:grid-cols-1">
        <StatusCard title="Riot Client" detail={riot ? 'Running on this device' : 'Start the Riot Client'} active={riot} />
        <StatusCard title="League Client" detail={league ? 'Ready for your next game' : 'Waiting for League'} active={league} />
        <StatusCard title="RiftPilot" detail={bridge?.api.reachable ? 'Cloud connected' : 'Reconnecting'} active={Boolean(bridge?.api.reachable)} />
      </div>

      <div className="grid grid-cols-[1.15fr_0.85fr] gap-5 max-xl:grid-cols-1">
        <Card>
          <CardHeader><div><CardTitle>Your local session</CardTitle><p className="mt-1 text-[11px] text-[#8b94ab]">A quiet check of what is available on this device.</p></div><Gamepad2 size={16} className="text-[#57e2c2]" /></CardHeader>
          <CardContent className="space-y-3 pt-3">
            <SessionRow label="Riot Client" value={riot ? 'Connected' : 'Not found'} active={riot} />
            <SessionRow label="League Client" value={league ? 'Connected' : 'Not found'} active={league} />
            <SessionRow label="Last checked" value={checked} active />
            <div className="rounded-xl border border-[#57e2c2]/12 bg-[#57e2c2]/[0.04] p-3">
              <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[#57e2c2]"><Sparkles size={11} /> {league ? 'Ready for game data' : 'One step away'}</div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-[#a8adc2]">
                {league ? 'Your League client is open. RiftPilot will refresh your local session as soon as there is something new.' : 'Open the Riot Client and sign in to League. RiftPilot will find it automatically.'}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><div><CardTitle>Made for your account</CardTitle><p className="mt-1 text-[11px] text-[#8b94ab]">Private by default.</p></div><ShieldCheck size={16} className="text-[#57e2c2]" /></CardHeader>
          <CardContent className="space-y-2 pt-3">
            <Feature icon={<Wifi size={13} />} title="Always in sync" detail="Your session state updates without hunting through menus." />
            <Feature icon={<Gamepad2 size={13} />} title="Your client, your control" detail="RiftPilot observes the local client and never touches your game input." />
            <Feature icon={<ShieldCheck size={13} />} title="No Riot password" detail="Riot credentials stay in Riot's own client. RiftPilot never asks for them." />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function StatusCard({ title, detail, active }: { title: string; detail: string; active: boolean }) {
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-[#101827] p-4">
      <div className="flex items-center justify-between"><span className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#7d869d]">{title}</span><StatusDot tone={active ? 'ok' : 'off'} pulse={active} /></div>
      <div className="mt-3 text-[13px] font-semibold text-white">{active ? 'Connected' : 'Waiting'}</div>
      <div className="mt-0.5 text-[10px] text-[#8b94ab]">{detail}</div>
    </div>
  )
}

function SessionRow({ label, value, active }: { label: string; value: string; active: boolean }) {
  return <div className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.05] bg-white/[0.015] px-3 py-2.5"><span className="text-[11px] text-[#8b94ab]">{label}</span><span className={`flex items-center gap-2 text-[11px] font-semibold ${active ? 'text-[#d9f9f0]' : 'text-[#8b94ab]'}`}><span className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-[#57e2c2]' : 'bg-[#596176]'}`} />{value}</span></div>
}

function Feature({ icon, title, detail }: { icon: React.ReactNode; title: string; detail: string }) {
  return <div className="flex gap-2.5 rounded-xl border border-white/[0.045] bg-white/[0.012] p-3"><div className="mt-0.5 text-[#57e2c2]">{icon}</div><div><div className="text-[11px] font-semibold text-white">{title}</div><p className="mt-0.5 text-[10px] leading-relaxed text-[#7d869d]">{detail}</p></div></div>
}
