import type { ReactNode } from 'react'
import { cn } from '../../lib/utils'

export function SectionHeading({
  eyebrow,
  title,
  description,
  action,
  className,
}: {
  eyebrow?: string
  title: string
  description?: string
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex items-end justify-between gap-4', className)}>
      <div>
        {eyebrow ? (
          <div className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-violet-300/80">{eyebrow}</div>
        ) : null}
        <h2 className="font-display text-[22px] font-extrabold tracking-[-0.035em] text-white text-balance">{title}</h2>
        {description ? <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ghost">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  )
}
