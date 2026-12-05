import { useState } from 'react'
import { cn } from '../../lib/utils'
import type { Champion } from '@shared/types'
import { championCardStyle } from '../../lib/visuals'

export function ChampionArt({
  champion,
  className,
  showName = true,
  size = 'md',
  rounded = 'rounded-2xl',
}: {
  champion: Champion
  className?: string
  showName?: boolean
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'hero'
  rounded?: string
}) {
  const [imageFailed, setImageFailed] = useState(false)
  const glyphSize = {
    xs: 'text-[11px]',
    sm: 'text-lg',
    md: 'text-4xl',
    lg: 'text-6xl',
    hero: 'text-[120px]',
  }[size]
  return (
    <div
      className={cn('champion-wash rune-lines isolate', rounded, className)}
      style={championCardStyle(champion.accent, champion.secondary)}
    >
      {!imageFailed && champion.splashUrl ? (
        <img
          src={champion.splashUrl}
          alt={champion.name}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImageFailed(true)}
          className="absolute inset-0 h-full w-full object-cover object-top opacity-90"
        />
      ) : null}
      <div className="absolute inset-0 bg-gradient-to-t from-[#080d1b] via-[#080d1b]/15 to-transparent" />
      <div className={cn('absolute inset-0 flex items-center justify-center', !imageFailed && 'opacity-0')}>
        <span className={cn('champion-glyph select-none', glyphSize, size === 'hero' && 'opacity-80')}>
          {champion.name.slice(0, 2).toUpperCase()}
        </span>
      </div>
      {showName ? (
        <div className="absolute inset-x-0 bottom-0 z-10 p-3">
          <div className="truncate font-display text-sm font-extrabold tracking-tight text-white drop-shadow">
            {champion.name}
          </div>
          {size !== 'xs' && size !== 'sm' ? (
            <div className="truncate text-[10px] text-white/55">{champion.title}</div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

export function ChampionSquare({
  champion,
  className,
  showLevel,
}: {
  champion: Champion
  className?: string
  showLevel?: number
}) {
  const [imageFailed, setImageFailed] = useState(false)
  return (
    <div
      className={cn('champion-wash rune-lines relative flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl', className)}
      style={championCardStyle(champion.accent, champion.secondary)}
    >
      {!imageFailed && champion.squareUrl ? (
        <img src={champion.squareUrl} alt={champion.name} loading="lazy" referrerPolicy="no-referrer" onError={() => setImageFailed(true)} className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <span className="champion-glyph relative z-10 text-[13px]">{champion.name.slice(0, 2).toUpperCase()}</span>
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/35 to-transparent" />
      {showLevel ? (
        <span className="absolute bottom-0 right-0 z-20 rounded-tl-lg bg-black/80 px-1 py-0.5 font-mono text-[8px] text-white">
          {showLevel}
        </span>
      ) : null}
    </div>
  )
}

export function TeamChampion({
  champion,
  size = 'md',
  dim,
}: {
  champion: Champion | null
  size?: 'sm' | 'md' | 'lg'
  dim?: boolean
}) {
  if (!champion) {
    return (
      <div
        className={cn(
          'flex items-center justify-center rounded-xl border border-dashed border-white/10 bg-white/[0.025] text-ghost',
          size === 'sm' ? 'h-9 w-9' : size === 'lg' ? 'h-16 w-16' : 'h-12 w-12',
          dim && 'opacity-40',
        )}
      >
        ?
      </div>
    )
  }
  return (
    <div className={cn('relative overflow-hidden rounded-xl', size === 'sm' ? 'h-9 w-9' : size === 'lg' ? 'h-16 w-16' : 'h-12 w-12', dim && 'opacity-50 grayscale')}>
      <ChampionArt champion={champion} showName={false} rounded="rounded-xl" size="sm" className="absolute inset-0" />
    </div>
  )
}
