import { useNavigate } from 'react-router-dom'
import { ChevronRight, Clock3, Eye, Swords } from 'lucide-react'
import type { Match } from '@shared/types'
import { championById } from '@shared/champions'
import { cn, formatCompact, formatDuration, kda, queueLabel, relativeTime, roleLabel } from '../../lib/utils'
import { ChampionSquare } from './ChampionArt'
import { Badge } from '../ui/Badge'

export function MatchRow({ match, compact = false }: { match: Match; compact?: boolean }) {
  const navigate = useNavigate()
  const champion = championById.get(match.championId)
  const ratio = kda(match.kills, match.deaths, match.assists)
  return (
    <button
      data-testid="match-row"
      onClick={() => navigate(`/matches/${match.id}`)}
      className={cn(
        'group relative flex w-full items-center gap-3 overflow-hidden rounded-xl border text-left transition-all duration-200',
        match.win
          ? 'border-teal/[0.13] bg-teal/[0.025] hover:border-teal/25 hover:bg-teal/[0.055]'
          : 'border-rose/[0.12] bg-rose/[0.025] hover:border-rose/25 hover:bg-rose/[0.05]',
        compact ? 'px-3 py-2.5' : 'px-3.5 py-3',
      )}
    >
      <span className={cn('absolute inset-y-0 left-0 w-[2px]', match.win ? 'bg-teal/70' : 'bg-rose/70')} />
      {champion ? <ChampionSquare champion={champion} className={compact ? 'h-9 w-9' : 'h-11 w-11'} /> : null}
      <div className="min-w-0 w-[104px]">
        <div className="truncate text-xs font-bold text-white">{match.championName}</div>
        <div className="mt-0.5 flex items-center gap-1.5 text-[9px] text-ghost">
          <span>{roleLabel(match.role)}</span>
          <span className="h-0.5 w-0.5 rounded-full bg-ghost/60" />
          <span>{queueLabel(match.queue)}</span>
        </div>
      </div>
      <div className="hidden w-[64px] shrink-0 sm:block">
        <Badge tone={match.win ? 'teal' : 'rose'} className="h-5 px-1.5 text-[9px]">
          {match.win ? 'Victory' : 'Defeat'}
        </Badge>
      </div>
      <div className="min-w-[90px]">
        <div className="font-mono text-xs font-semibold text-white">
          {match.kills} <span className="text-ghost">/</span> <span className="text-rose/90">{match.deaths}</span>{' '}
          <span className="text-ghost">/</span> {match.assists}
        </div>
        <div className="text-[9px] text-ghost">{ratio} KDA</div>
      </div>
      <div className="hidden w-[74px] shrink-0 md:block">
        <div className="text-xs font-semibold text-mist">{match.csPerMin} CS/m</div>
        <div className="text-[9px] text-ghost">{formatCompact(match.damage)} dmg</div>
      </div>
      <div className="hidden items-center gap-1 lg:flex">
        {match.itemNames.slice(0, 6).map((item, index) => (
          <span
            key={`${item}-${index}`}
            title={item}
            className="flex h-6 w-6 items-center justify-center rounded-md border border-white/[0.08] bg-white/[0.035] text-[7px] font-bold text-ghost"
          >
            {item.slice(0, 1)}
          </span>
        ))}
      </div>
      <div className="ml-auto hidden shrink-0 items-center gap-3 text-[9px] text-ghost xl:flex">
        <span className="flex items-center gap-1"><Clock3 size={10} /> {formatDuration(match.gameDurationSeconds)}</span>
        <span className="flex items-center gap-1"><Eye size={10} /> {match.visionScore}</span>
        <span>{relativeTime(match.playedAt)}</span>
      </div>
      <ChevronRight size={14} className="shrink-0 text-ghost/50 transition group-hover:translate-x-0.5 group-hover:text-white" />
    </button>
  )
}
