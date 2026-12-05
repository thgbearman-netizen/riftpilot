import type { AnalystReport, Match, PerformanceSummary, Role } from './types'

function average(values: number[]): number {
  if (values.length === 0) return 0
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function round(value: number, digits = 1): number {
  const power = 10 ** digits
  return Math.round(value * power) / power
}

function stdDev(values: number[]): number {
  if (values.length <= 1) return 0
  const mean = average(values)
  return Math.sqrt(average(values.map((value) => (value - mean) ** 2)))
}

export function computePerformance(matches: Match[]): PerformanceSummary {
  const ordered = [...matches].sort(
    (a, b) => new Date(b.playedAt).getTime() - new Date(a.playedAt).getTime(),
  )
  const games = ordered.length
  const wins = ordered.filter((match) => match.win).length
  const totalKills = ordered.reduce((sum, match) => sum + match.kills, 0)
  const totalDeaths = ordered.reduce((sum, match) => sum + match.deaths, 0)
  const totalAssists = ordered.reduce((sum, match) => sum + match.assists, 0)
  const totalMinutes = ordered.reduce((sum, match) => sum + match.gameDurationSeconds / 60, 0)
  const totalDamage = ordered.reduce((sum, match) => sum + match.damage, 0)
  const killParticipationValues = ordered.map((match) => {
    const player = match.participants.find((p) => p.isPlayer)
    if (!player) return 0
    const teamKills = match.participants
      .filter((p) => p.team === player.team)
      .reduce((sum, p) => sum + p.kills, 0)
    return teamKills === 0 ? 0 : ((player.kills + player.assists) / teamKills) * 100
  })

  let streakType: 'win' | 'loss' = 'win'
  let streakCount = 0
  for (const match of ordered) {
    const type = match.win ? 'win' : 'loss'
    if (streakCount === 0) {
      streakType = type
      streakCount = 1
    } else if (type === streakType) {
      streakCount += 1
    } else {
      break
    }
  }

  const roleMap = new Map<Role, { games: number; wins: number }>()
  for (const match of ordered) {
    const entry = roleMap.get(match.role) ?? { games: 0, wins: 0 }
    entry.games += 1
    if (match.win) entry.wins += 1
    roleMap.set(match.role, entry)
  }

  const championMap = new Map<string, { championName: string; games: number; wins: number; kills: number; deaths: number; assists: number }>()
  for (const match of ordered) {
    const entry = championMap.get(match.championId) ?? {
      championName: match.championName,
      games: 0,
      wins: 0,
      kills: 0,
      deaths: 0,
      assists: 0,
    }
    entry.games += 1
    if (match.win) entry.wins += 1
    entry.kills += match.kills
    entry.deaths += match.deaths
    entry.assists += match.assists
    championMap.set(match.championId, entry)
  }

  const csPerMinValues = ordered.map((match) => match.csPerMin)
  const consistency = round(Math.max(0, Math.min(100, 100 - stdDev(csPerMinValues) * 8 - (totalDeaths / Math.max(1, games)) * 3)), 0)

  return {
    games,
    wins,
    losses: games - wins,
    winRate: games === 0 ? 0 : round((wins / games) * 100, 0),
    avgKills: round(totalKills / Math.max(1, games)),
    avgDeaths: round(totalDeaths / Math.max(1, games)),
    avgAssists: round(totalAssists / Math.max(1, games)),
    kda: round((totalKills + totalAssists) / Math.max(1, totalDeaths), 2),
    avgCsPerMin: round(average(csPerMinValues)),
    avgDamagePerMin: round(totalDamage / Math.max(1, totalMinutes)),
    killParticipation: round(average(killParticipationValues), 0),
    avgVisionScore: round(average(ordered.map((match) => match.visionScore))),
    consistency,
    currentStreak: { type: streakType, count: streakCount },
    roleBreakdown: Array.from(roleMap.entries())
      .map(([role, entry]) => ({
        role,
        games: entry.games,
        winRate: round((entry.wins / entry.games) * 100, 0),
      }))
      .sort((a, b) => b.games - a.games),
    championBreakdown: Array.from(championMap.entries())
      .map(([championId, entry]) => ({
        championId,
        championName: entry.championName,
        games: entry.games,
        winRate: round((entry.wins / entry.games) * 100, 0),
        kda: round((entry.kills + entry.assists) / Math.max(1, entry.deaths), 2),
      }))
      .sort((a, b) => b.games - a.games || b.winRate - a.winRate),
    trend: ordered
      .slice(0, 10)
      .reverse()
      .map((match, index) => ({
        index,
        result: match.win ? 'W' : 'L',
        kills: match.kills,
        deaths: match.deaths,
        assists: match.assists,
        csPerMin: match.csPerMin,
        damage: match.damage,
        minute: Math.round(match.gameDurationSeconds / 60),
      })),
  }
}

export function buildAnalystReport(matches: Match[], style: 'concise' | 'detailed' = 'detailed'): AnalystReport {
  const stats = computePerformance(matches)
  const sample = [...matches].sort(
    (a, b) => new Date(b.playedAt).getTime() - new Date(a.playedAt).getTime(),
  )
  const bestChampion = [...stats.championBreakdown].sort((a, b) => b.winRate - a.winRate || b.games - a.games)[0]
  const worstRole = [...stats.roleBreakdown].sort((a, b) => a.winRate - b.winRate)[0]
  const bestRole = [...stats.roleBreakdown].sort((a, b) => b.winRate - a.winRate)[0]
  const recent = sample.slice(0, 5)
  const older = sample.slice(5, 10)
  const recentDeaths = average(recent.map((match) => match.deaths))
  const olderDeaths = average(older.map((match) => match.deaths))
  const recentCs = average(recent.map((match) => match.csPerMin))
  const olderCs = average(older.map((match) => match.csPerMin))
  const deathDirection = recentDeaths <= olderDeaths ? 'improving' : 'rising'
  const csDirection = recentCs >= olderCs ? 'up' : 'down'

  const strengths = [
    {
      title: bestChampion ? `${bestChampion.championName} is your sharpest weapon` : 'Stable champion pool',
      detail: bestChampion
        ? `${bestChampion.winRate}% over ${bestChampion.games} games with a ${bestChampion.kda.toFixed(2)} KDA. Keep this pick available in your primary role.`
        : 'Your pool does not yet have enough games to isolate a reliable strength.',
    },
    {
      title: `Vision score averages ${stats.avgVisionScore}`,
      detail:
        stats.avgVisionScore >= 20
          ? 'Your ward contribution is above the ten-match baseline for your roles. Use that information to contest objectives earlier.'
          : 'Your vision contribution is a leverage point: placing one extra wave-adjacent ward before each objective can convert more picks into towers.',
    },
    {
      title: `Kill participation at ${stats.killParticipation}%`,
      detail:
        stats.killParticipation >= 55
          ? 'You are consistently present for your team’s conversions. Keep moving with the wave that has priority.'
          : 'You are leaving fights early. Track the first enemy rotation after shoving a wave and shadow it when your lane state allows.',
    },
  ]

  const focusAreas = [
    {
      title: `Deaths are ${deathDirection}`,
      detail: `Recent five-match average: ${recentDeaths.toFixed(1)} deaths. Previous five: ${olderDeaths.toFixed(1)}. This is a trend across these matches, not a claim about any single death.`,
      drill: 'Review the first death in each loss and name the information you did not have before the play.',
    },
    {
      title: `CS/min is ${csDirection} (${recentCs.toFixed(1)} recent vs ${olderCs.toFixed(1)} prior)`,
      detail:
        recentCs >= 6
          ? 'Your economy is functional. The next step is converting lane priority into deeper vision rather than simply farming more.'
          : 'Your economy is below a stable carry baseline. Aim for one clean side-wave catch-up per minute after the first tower falls.',
      drill: 'Before every objective spawn, clear one wave and place one ward on the path your team will walk.',
    },
    {
      title: `Your ${worstRole?.role ?? 'secondary'} role is the least stable`,
      detail: worstRole
        ? `${worstRole.winRate}% across ${worstRole.games} games. Limit the champion pool here to two comfort picks before expanding.`
        : 'Add more role data to make this comparison reliable.',
      drill: 'Play a two-champion pool for the next five games and log the first losing trade in each game.',
    },
  ]

  const grade =
    stats.winRate >= 65 ? 'A' : stats.winRate >= 57 ? 'B+' : stats.winRate >= 50 ? 'B' : stats.winRate >= 40 ? 'C' : 'D'

  const summary =
    stats.games === 0
      ? 'No matches are cached for this Riot identity yet. Sync official match data or run the labeled simulation to generate an analysis.'
      : style === 'concise'
        ? `${stats.winRate}% over ${stats.games} games. ${bestChampion?.championName ?? 'Your pool'} is the clearest positive signal; control early deaths and turn lane priority into vision before each objective.`
        : `Across ${stats.games} cached games you are ${stats.wins}–${stats.losses} with a ${stats.kda.toFixed(2)} KDA and ${stats.avgCsPerMin} CS/min. ${bestRole ? `Your ${bestRole.role.toLowerCase()} role is your strongest sample at ${bestRole.winRate}%` : 'Your role sample is still small'}. The most actionable pattern is not a single bad game: it is the relationship between early deaths and objective control. Keep the ${bestChampion?.championName ?? 'comfort pick'} available, and treat the first two deaths of each loss as review points rather than trying to change your entire style.`

  return {
    generatedAt: new Date().toISOString(),
    sampleSize: stats.games,
    summary,
    grade,
    headline:
      stats.winRate >= 60
        ? 'Your process is converting into results.'
        : stats.winRate >= 50
          ? 'Stable baseline. Sharpen the edges.'
          : 'The sample says: simplify before expanding.',
    strengths,
    focusAreas,
    championPicks: stats.championBreakdown.slice(0, 3).map((entry) => ({
      champion: entry.championName,
      verdict: entry.winRate >= 60 ? 'Prioritize' : entry.games >= 3 ? 'Keep warm' : 'Small sample',
      reason: `${entry.games} games, ${entry.winRate}% win rate, ${entry.kda.toFixed(2)} KDA.`,
    })),
    trendNarrative:
      stats.games >= 4
        ? `Recent form is ${recent.filter((match) => match.win).length}W–${recent.filter((match) => !match.win).length}L. The comparison uses only your ten cached games; it does not infer unrecorded deaths or team communication.`
        : 'At least four games are needed before a trend comparison is meaningful.',
  }
}

export function answerAnalystQuestion(question: string, matches: Match[]): string {
  const stats = computePerformance(matches)
  const normalized = question.toLowerCase()
  if (stats.games === 0) return 'There are no cached matches yet, so I cannot make a data-backed claim. Sync matches or run the simulated cache from Diagnostics, then ask again.'
  if (normalized.includes('death') || normalized.includes('die')) {
    return `Your ten-match average is ${stats.avgDeaths} deaths per game, with a ${stats.kda.toFixed(2)} KDA. The recent five-game sample is just a directional signal. Review deaths that happened before your first completed item and before the first objective — those are the least ambiguous review points.`
  }
  if (normalized.includes('cs') || normalized.includes('farm') || normalized.includes('gold')) {
    return `You average ${stats.avgCsPerMin} CS/min across ${stats.games} cached games. ${stats.avgCsPerMin < 6 ? 'Pick one side wave per minute after the first tower falls and do not skip it for a low-value fight.' : 'Your farming baseline is healthy; the next gain is trading a wave for deeper vision before objectives.'}`
  }
  if (normalized.includes('champ') || normalized.includes('pick') || normalized.includes('pool')) {
    const best = [...stats.championBreakdown].sort((a, b) => b.winRate - a.winRate || b.games - a.games)[0]
    return best
      ? `${best.championName} is your strongest champion at ${best.winRate}% over ${best.games} games. Keep your pool narrow: use ${best.championName} plus one blind-safe pick, and only expand when both have at least five games.`
      : 'No champion has enough match data for a recommendation. Play a small sample before widening the pool.'
  }
  if (normalized.includes('vision') || normalized.includes('ward')) {
    return `You average ${stats.avgVisionScore} vision score. Pair each objective with one wave of priority and one ward on the path your team must walk. That is a concrete, data-visible improvement without guessing why any specific fight was lost.`
  }
  if (normalized.includes('rank') || normalized.includes('climb')) {
    return `The account is ${stats.wins}–${stats.losses} over the last ${stats.games} cached games. Climbing advice: protect your strongest role sample (${stats.roleBreakdown[0]?.role ?? 'primary role'}), stop queueing after two losses, and review one first-death clip between games. The app cannot see games that are not in the cache.`
  }
  return `Last ten matches: ${stats.winRate}% win rate, ${stats.kda.toFixed(2)} KDA, ${stats.avgCsPerMin} CS/min, ${stats.avgDeaths} deaths per game. Strongest champion: ${stats.championBreakdown[0]?.championName ?? 'not enough data'}. Topics: deaths, farm, champion pool, vision, consistency.`
}
