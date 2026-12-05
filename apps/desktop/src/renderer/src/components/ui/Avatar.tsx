import { cn, initials } from '../../lib/utils'
import { avatarGradient } from '../../lib/visuals'

interface AvatarProps {
  name: string
  color?: string
  avatarUrl?: string | null
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
  status?: string
  className?: string
  square?: boolean
  subtitle?: string
  badge?: { label: string; color?: string } | null
  showHoverCard?: boolean
}

const sizes = {
  xs: 'h-6 w-6 text-[9px]',
  sm: 'h-8 w-8 text-[10px]',
  md: 'h-10 w-10 text-xs',
  lg: 'h-12 w-12 text-sm',
  xl: 'h-16 w-16 text-lg',
}

const dotSizes = {
  xs: 'h-1.5 w-1.5 border',
  sm: 'h-2 w-2 border',
  md: 'h-2.5 w-2.5 border-2',
  lg: 'h-3 w-3 border-2',
  xl: 'h-4 w-4 border-2',
}

export function Avatar({ name, color = 'violet', avatarUrl, size = 'md', status, className, square, subtitle, badge, showHoverCard = true }: AvatarProps) {
  return (
    <div className={cn('group/avatar relative shrink-0', className)}>
      <div
        className={cn(
          'avatar-orb flex items-center justify-center overflow-hidden bg-gradient-to-br font-display font-bold text-white shadow-inner ring-1 ring-white/10',
          avatarGradient(color),
          sizes[size],
          square ? 'rounded-[6px]' : 'avatar-shape',
        )}
      >
        {avatarUrl ? (
          <img src={avatarUrl} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
        ) : (
          <span className="drop-shadow-sm">{initials(name)}</span>
        )}
      </div>
      {badge ? <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 translate-y-1/2 rounded-[4px] border border-white/15 bg-[#101827] px-1 py-0.5 text-[6px] font-black uppercase tracking-wider text-gold shadow-lg">{badge.label}</span> : null}
      {status ? (
        <span
          className={cn(
            'absolute -bottom-0.5 -right-0.5 border-2 border-void',
            dotSizes[size],
            status === 'online'
              ? 'rotate-45 rounded-[1px] bg-teal'
              : status === 'idle'
                ? 'rounded-[1px] bg-gold [clip-path:polygon(0_0,100%_0,100%_50%,0_50%)]'
                : status === 'dnd'
                  ? 'h-1.5 w-3 rounded-[1px] bg-rose'
                  : 'rounded-[1px] border border-ghost bg-transparent',
          )}
        />
      ) : null}
      {showHoverCard ? (
        <div className="rift-menu pointer-events-none absolute left-0 top-full z-50 mt-2 hidden w-52 translate-y-1 p-3 transition duration-200 group-hover/avatar:block group-hover/avatar:translate-y-0">
          <div className="text-[12px] font-bold text-white">{name}</div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[9px] text-[#7d869d]"><span className={cn('h-1.5 w-1.5 rotate-45 rounded-[1px]', status === 'online' ? 'bg-teal' : status === 'idle' ? 'bg-gold' : status === 'dnd' ? 'bg-rose' : 'bg-ghost')} />{status ?? 'offline'}{subtitle ? ` · ${subtitle}` : ''}</div>
        </div>
      ) : null}
    </div>
  )
}
