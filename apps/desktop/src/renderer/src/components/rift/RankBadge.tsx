import { cn } from '../../lib/utils'
import { rankAccent } from '../../lib/visuals'

export function RankBadge({
  tier,
  division,
  lp,
  size = 'md',
  showLp = false,
  className,
}: {
  tier: string
  division?: string
  lp?: number
  size?: 'sm' | 'md' | 'lg'
  showLp?: boolean
  className?: string
}) {
  const accent = rankAccent(tier)
  const initials = tier === 'Unranked' ? 'U' : tier.slice(0, 1).toUpperCase()
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <div
        className={cn(
          'relative flex items-center justify-center rounded-2xl border',
          size === 'sm' ? 'h-9 w-9' : size === 'lg' ? 'h-16 w-16' : 'h-11 w-11',
        )}
        style={{
          borderColor: `${accent}44`,
          background: `radial-gradient(circle at 35% 25%, ${accent}26, transparent 70%), #101017`,
          boxShadow: `inset 0 0 20px ${accent}12`,
        }}
      >
        <span
          className={cn('font-display font-black tracking-[-0.08em]', size === 'lg' ? 'text-2xl' : size === 'sm' ? 'text-sm' : 'text-lg')}
          style={{ color: accent }}
        >
          {initials}
        </span>
        <span className="absolute -bottom-1 -right-1 h-3 w-3 rounded-full border-2 border-panel" style={{ background: accent }} />
      </div>
      <div className="min-w-0">
        <div className="flex items-baseline gap-1.5">
          <span className={cn('font-display font-bold text-white', size === 'lg' ? 'text-lg' : 'text-sm')}>
            {tier}
          </span>
          {division ? <span className="text-xs font-semibold text-mist">{division}</span> : null}
        </div>
        <div className="flex items-center gap-2 text-[10px] text-ghost">
          <span>Ranked Solo</span>
          {showLp && lp !== undefined ? <span className="font-mono text-gold">{lp} LP</span> : null}
        </div>
      </div>
    </div>
  )
}
