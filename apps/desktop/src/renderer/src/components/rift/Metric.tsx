import { cn } from '../../lib/utils'

export function Metric({
  label,
  value,
  sub,
  tone,
  className,
}: {
  label: string
  value: string | number
  sub?: string
  tone?: 'positive' | 'negative' | 'neutral'
  className?: string
}) {
  return (
    <div className={cn('min-w-0', className)}>
      <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ghost">{label}</div>
      <div
        className={cn(
          'mt-1 font-display text-lg font-extrabold tracking-tight',
          tone === 'positive' ? 'text-teal' : tone === 'negative' ? 'text-rose' : 'text-white',
        )}
      >
        {value}
      </div>
      {sub ? <div className="truncate text-[10px] text-ghost">{sub}</div> : null}
    </div>
  )
}
