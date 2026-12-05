import type { CSSProperties } from 'react'
import { cn } from './utils'

const AVATAR_GRADIENTS: Record<string, string> = {
  violet: 'from-[#8b5cf6] via-[#6d28d9] to-[#2e1065]',
  teal: 'from-[#62e4cf] via-[#179b8d] to-[#0d3e3a]',
  rose: 'from-[#ff94ad] via-[#d94a70] to-[#4b1728]',
  gold: 'from-[#f3d58c] via-[#b78b35] to-[#3e2d10]',
  blue: 'from-[#81b8ff] via-[#3b71ca] to-[#142849]',
  orange: 'from-[#ffb27a] via-[#c9632d] to-[#41200f]',
  green: 'from-[#9ce89a] via-[#3f9d52] to-[#16351f]',
  pink: 'from-[#f4a6df] via-[#b34a98] to-[#3c1634]',
  self: 'from-[#b28cff] via-[#6d28d9] to-[#2a1258]',
  hash: 'from-[#67677f] via-[#36364a] to-[#171721]',
  system: 'from-[#b28cff] via-[#5f35c9] to-[#1e1435]',
}

export function avatarGradient(key: string): string {
  return AVATAR_GRADIENTS[key] ?? AVATAR_GRADIENTS.violet!
}

export function rankAccent(tier: string): string {
  const normalized = tier.toLowerCase()
  if (normalized.includes('iron')) return '#7c7f8b'
  if (normalized.includes('bronze')) return '#b0794d'
  if (normalized.includes('silver')) return '#aab3c2'
  if (normalized.includes('gold')) return '#d8b25c'
  if (normalized.includes('platinum')) return '#5fd4bf'
  if (normalized.includes('emerald')) return '#4fc38a'
  if (normalized.includes('diamond')) return '#78a6ff'
  if (normalized.includes('master')) return '#c47cff'
  if (normalized.includes('grandmaster')) return '#ff6a7f'
  if (normalized.includes('challenger')) return '#f3d27d'
  return '#9b9bac'
}

export function statusColor(status: string): string {
  if (status === 'online') return '#54d6c0'
  if (status === 'idle') return '#f0c76b'
  if (status === 'dnd') return '#f07793'
  return '#555566'
}

export function championCardStyle(accent: string, secondary: string): CSSProperties {
  return {
    ['--champ-accent' as string]: accent,
    ['--champ-secondary' as string]: secondary,
  }
}

export function deltaTone(value: number): string {
  if (value > 0) return 'text-teal'
  if (value < 0) return 'text-rose'
  return 'text-mist'
}

export function combineClasses(...values: Array<string | false | null | undefined>): string {
  return cn(...values)
}
