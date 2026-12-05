import { cn } from '../../lib/utils'

export function StatusDot({ tone, pulse = false, className }: { tone: 'ok' | 'waiting' | 'off' | 'error'; pulse?: boolean; className?: string }) {
  return <span aria-hidden="true" className={cn('status-dot', `status-dot-${tone}`, pulse && 'status-dot-pulse', className)} />
}
