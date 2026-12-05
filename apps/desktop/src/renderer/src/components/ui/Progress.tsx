import { cn } from '../../lib/utils'

export function Progress({
  value,
  className,
  tone = 'violet',
}: {
  value: number
  className?: string
  tone?: 'violet' | 'teal' | 'gold' | 'rose'
}) {
  const toneClasses = {
    violet: 'from-violet-400 to-violet-600',
    teal: 'from-teal to-emerald-500',
    gold: 'from-gold to-amber-600',
    rose: 'from-rose to-rose-600',
  }
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]', className)}>
      <div
        className={cn('h-full rounded-full bg-gradient-to-r transition-all duration-700', toneClasses[tone])}
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  )
}
