import { useNavigate } from 'react-router-dom'
import { Link2, ShieldCheck } from 'lucide-react'
import { Button } from '../ui/Button'

export function NoRiotIdentity({ title = 'No Riot identity linked' }: { title?: string }) {
  const navigate = useNavigate()
  return (
    <div className="flex min-h-[420px] flex-col items-center justify-center rounded-3xl border border-dashed border-white/10 bg-white/[0.015] px-8 py-14 text-center">
      <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-violet-400/20 bg-violet-500/10 text-violet-200">
        <Link2 size={24} />
      </div>
      <h2 className="font-display text-xl font-extrabold tracking-tight text-white">{title}</h2>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-ghost">
        Link a public Riot identity through the official API to load your rank and matches. RiftPilot never asks for your Riot password.
      </p>
      <div className="mt-5 flex items-center gap-2">
        <Button variant="primary" onClick={() => navigate('/settings?tab=riot')}>
          <Link2 size={15} /> Link a Riot identity
        </Button>
        <div className="flex items-center gap-1.5 rounded-lg border border-white/[0.06] px-3 py-2 text-[10px] text-ghost">
          <ShieldCheck size={12} className="text-teal" /> Read-only
        </div>
      </div>
    </div>
  )
}
