import { format } from 'date-fns'
import type { QueueType, Role } from '@shared/types'

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ')
}

export function formatCompact(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}K`
  return String(Math.round(value))
}

export function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  const remainder = seconds % 60
  return `${minutes}:${String(remainder).padStart(2, '0')}`
}

export function formatMinutes(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  return `${minutes}m`
}

export function relativeTime(date: string): string {
  try {
    const target = new Date(date)
    const delta = target.getTime() - Date.now()
    const absolute = Math.abs(delta)
    const future = delta > 0
    if (absolute < 45_000) return 'now'
    if (absolute < 3_600_000) {
      const minutes = Math.max(1, Math.round(absolute / 60_000))
      return future ? `in ${minutes}m` : `${minutes}m`
    }
    if (absolute < 86_400_000) {
      const hours = Math.max(1, Math.round(absolute / 3_600_000))
      return future ? `in ${hours}h` : `${hours}h`
    }
    if (absolute < 7 * 86_400_000) return format(target, 'EEE')
    return format(target, 'MMM d')
  } catch {
    return '—'
  }
}

export function shortDate(date: string): string {
  try {
    return format(new Date(date), 'MMM d, h:mm a')
  } catch {
    return 'Unknown date'
  }
}

export function dayLabel(date: string): string {
  try {
    return format(new Date(date), 'EEEE, MMM d')
  } catch {
    return 'Unknown'
  }
}

export function queueLabel(queue: QueueType): string {
  const labels: Record<QueueType, string> = {
    RANKED_SOLO: 'Ranked Solo',
    RANKED_FLEX: 'Ranked Flex',
    NORMAL: 'Normal Draft',
    ARAM: 'ARAM',
    CLASH: 'Clash',
  }
  return labels[queue]
}

export function roleLabel(role: Role): string {
  const labels: Record<Role, string> = {
    TOP: 'Top',
    JUNGLE: 'Jungle',
    MID: 'Mid',
    ADC: 'Bot',
    SUPPORT: 'Support',
  }
  return labels[role]
}

export function kda(kills: number, deaths: number, assists: number): string {
  return ((kills + assists) / Math.max(1, deaths)).toFixed(2)
}

export function getErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return message
    .replace(/^Error invoking remote method '[^']+': Error:?\s*/, '')
    .replace(/^Error:?\s*/, '')
    .trim()
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase()
}

export function hashString(value: string): number {
  let hash = 0
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash << 5) - hash + value.charCodeAt(index)
    hash |= 0
  }
  return Math.abs(hash)
}

export function pct(value: number, total: number): number {
  if (total === 0) return 0
  return Math.round((value / total) * 100)
}
