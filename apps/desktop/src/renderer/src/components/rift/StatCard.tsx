import type { LucideIcon } from 'lucide-react'
import { cn } from '../../lib/utils'

export function StatCard({
  label,
  value,
  detail,
  icon: Icon,
  tone = 'violet',
  className,
}: {
  label: string
  value: string
  detail?: string
  icon?: LucideIcon
  tone?: 'violet' | 'teal' | 'rose' | 'gold'
  className?: string
}) {
  const tones = {
    violet: 'text-violet-300 bg-violet-500/10 border-violet-400/15',
    teal: 'text-teal bg-teal/10 border-teal/15',
    rose: 'text-rose bg-rose/10 border-rose/15',
    gold: 'text-gold bg-gold/10 border-gold/15',
  }
  return (
    <div className={cn('rounded-2xl border border-white/[0.07] bg-panel/80 p-4', className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-ghost">{label}</span>
        {Icon ? (
          <span className={cn('flex h-7 w-7 items-center justify-center rounded-lg border', tones[tone])}>
            <Icon size={13} />
          </span>
        ) : null}
      </div>
      <div className="mt-3 font-display text-2xl font-extrabold tracking-[-0.04em] text-white">{value}</div>
      {detail ? <div className="mt-1 text-[11px] text-ghost">{detail}</div> : null}
    </div>
  )
}
