import type { HTMLAttributes } from 'react'
import { cn } from '../../lib/utils'

type Tone = 'neutral' | 'violet' | 'teal' | 'rose' | 'gold' | 'outline'

const tones: Record<Tone, string> = {
  neutral: 'bg-white/[0.06] text-mist border-white/[0.07]',
  violet: 'bg-violet-500/14 text-violet-200 border-violet-400/20',
  teal: 'bg-teal/10 text-teal border-teal/20',
  rose: 'bg-rose/10 text-rose border-rose/20',
  gold: 'bg-gold/10 text-gold border-gold/20',
  outline: 'bg-transparent text-ghost border-white/10',
}

export function Badge({
  className,
  tone = 'neutral',
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center gap-1 rounded-md border px-2 text-[10px] font-semibold tracking-normal',
        tones[tone],
        className,
      )}
      {...props}
    />
  )
}
