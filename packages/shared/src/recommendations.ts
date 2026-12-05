import { championById, championsForRole } from './champions'
import type { Champion, ChampionPerformance, Role } from './types'

export interface RecommendationInput {
  role: Role
  performances: ChampionPerformance[]
  allyChampionIds?: string[]
  enemyChampionIds?: string[]
  limit?: number
}

export interface ChampionRecommendation {
  champion: Champion
  role: Role
  score: number
  confidence: 'High' | 'Medium' | 'Low'
  personalWinRate: number | null
  personalGames: number
  masteryLevel: number
  reasons: string[]
  caution: string | null
  laneEdge: 'Favored' | 'Even' | 'Tough' | 'Unknown'
}

export interface BanRecommendation {
  champion: Champion
  score: number
  reason: string
}

const MATCHUP_PRESSURE: Record<string, string[]> = {
  Ahri: ['Yasuo', 'Kassadin', 'Sylas'],
  Akali: ['Lissandra', 'Galio', 'Vex'],
  Caitlyn: ['Samira', 'Nilah', 'Sivir'],
  Jinx: ['Draven', 'Lucian', 'Samira'],
  Kaisa: ['Caitlyn', 'Ashe', 'Draven'],
  Leona: ['Morgana', 'Janna', 'Milio'],
  Thresh: ['Morgana', 'Lulu', 'Janna'],
  LeeSin: ['Nidalee', 'Graves', 'Lillia'],
  Garen: ['Quinn', 'Vayne', 'Camille'],
  Sett: ['Quinn', 'Vayne', 'Janna'],
  Yasuo: ['Renekton', 'Pantheon', 'Malphite'],
  Yone: ['Renekton', 'Pantheon', 'Malphite'],
}

const BLIND_SAFE = new Set(['Ahri', 'Orianna', 'Garen', 'Jinx', 'Caitlyn', 'Nautilus', 'Thresh', 'Graves'])
const ENGAGE = new Set(['Alistar', 'Amumu', 'Leona', 'Nautilus', 'Rell', 'Rakan', 'Malphite', 'Sett', 'Vi'])
const PEEL = new Set(['Janna', 'Thresh', 'Karma', 'Seraphine'])
const SCALING = new Set(['Jinx', 'Kaisa', 'Vayne', 'Viktor', 'Orianna', 'Senna', 'Seraphine', 'Aphelios'])
const EARLY = new Set(['Renekton', 'LeeSin', 'Lucian', 'Nidalee', 'Vi', 'Leona', 'Nautilus'])

function clamp(value: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, value))
}

function names(ids: string[]): string {
  return ids.map((id) => championById.get(id)?.name ?? id).join(', ')
}

export function recommendChampions(input: RecommendationInput): ChampionRecommendation[] {
  const performanceMap = new Map(input.performances.map((entry) => [entry.championId, entry]))
  const enemyIds = input.enemyChampionIds ?? []
  const allyIds = input.allyChampionIds ?? []
  const rolePool = championsForRole(input.role)
  const fallbackPool = input.performances
    .map((entry) => championById.get(entry.championId))
    .filter((champion): champion is Champion => Boolean(champion))
  const candidates = [...rolePool]
  for (const champion of fallbackPool) {
    if (!candidates.some((candidate) => candidate.id === champion.id)) candidates.push(champion)
  }

  const ranked = candidates.map((champion) => {
    const perf = performanceMap.get(champion.id)
    const games = perf?.games ?? 0
    const personalWinRate = perf && games > 0 ? Math.round((perf.wins / games) * 100) : null
    const mastery = perf?.masteryLevel ?? 0
    const reasons: string[] = []
    let score = 44

    if (personalWinRate !== null) {
      score += clamp((personalWinRate - 50) * 1.15, -22, 24)
      if (personalWinRate >= 58) {
        reasons.push(`${personalWinRate}% win rate across ${games} games on this patch cycle.`)
      } else if (personalWinRate >= 52) {
        reasons.push(`Positive personal record: ${personalWinRate}% over ${games} games.`)
      }
    } else {
      score -= 3
    }

    if (mastery >= 9) {
      score += 9
      reasons.push(`Mastery ${mastery} — comfortable execution under pressure.`)
    } else if (mastery >= 6) {
      score += 5
      reasons.push(`Mastery ${mastery} provides a reliable baseline.`)
    }

    if (perf && perf.games > 0) score += clamp(perf.kda * 1.8, 0, 12)

    const roleFit = champion.roles.includes(input.role)
    if (!roleFit) score -= 16
    if (champion.roles[0] === input.role) score += 4

    const enemyHints = MATCHUP_PRESSURE[champion.id] ?? []
    const exposedMatchups = enemyIds.filter((id) => enemyHints.includes(id))
    if (exposedMatchups.length > 0) {
      score -= exposedMatchups.length * 6
      reasons.push(`Respect the ${names(exposedMatchups)} matchup.`)
    } else if (enemyIds.length > 0) {
      score += 3
      reasons.push('No hard counter is visible in the confirmed enemy picks.')
    }

    if (BLIND_SAFE.has(champion.id)) {
      score += 5
      reasons.push('Dependable blind-pick profile with few draft constraints.')
    }

    if (input.role === 'SUPPORT' && ENGAGE.has(champion.id)) {
      const allyCarry = allyIds.some((id) => ['Jinx', 'Kaisa', 'Vayne', 'Aphelios', 'Samira', 'Caitlyn'].includes(id))
      if (allyCarry) {
        score += 7
        reasons.push('Engage pairs well with the carry already locked on your team.')
      }
    }

    if (input.role === 'ADC' || input.role === 'MID') {
      if (allyIds.some((id) => ENGAGE.has(id))) {
        score += 5
        reasons.push('Your team has reliable engage to start fights for you.')
      }
      if (allyIds.some((id) => PEEL.has(id))) {
        score += 3
        reasons.push('Peel support gives you room to play a longer-range profile.')
      }
      if (SCALING.has(champion.id) && allyIds.some((id) => EARLY.has(id))) {
        score += 2
        reasons.push('Early pressure elsewhere lets you reach your scaling spikes.')
      }
    }

    if (champion.difficulty === 'High') score -= 2
    if (mastery <= 3 && champion.difficulty === 'High') score -= 5

    const laneEdge: ChampionRecommendation['laneEdge'] =
      exposedMatchups.length > 0 ? 'Tough' : enemyIds.length === 0 ? 'Unknown' : 'Favored'

    if (reasons.length === 0) {
      reasons.push('Balanced role fit; no strong personal signal has enough games yet.')
    }

    const caution =
      exposedMatchups.length > 0
        ? `Confirmed counter pressure from ${names(exposedMatchups)}.`
        : games < 3
          ? 'Small personal sample — treat this as a draft suggestion, not a proven counter.'
          : null

    const confidence: ChampionRecommendation['confidence'] =
      games >= 6 && personalWinRate !== null && mastery >= 6
        ? 'High'
        : games >= 3 || mastery >= 7
          ? 'Medium'
          : 'Low'

    return {
      champion,
      role: input.role,
      score: Math.round(clamp(score, 8, 98)),
      confidence,
      personalWinRate,
      personalGames: games,
      masteryLevel: mastery,
      reasons: reasons.slice(0, 4),
      caution,
      laneEdge,
    }
  })

  return ranked
    .sort((a, b) => b.score - a.score || a.champion.name.localeCompare(b.champion.name))
    .slice(0, input.limit ?? 6)
}

export function recommendBans(enemyChampionIds: string[] = [], limit = 4): BanRecommendation[] {
  const all = Array.from(championById.values())
  return all
    .map((champion) => {
      let score = 35
      if (['Yasuo', 'Yone', 'Kaisa', 'Caitlyn', 'LeeSin', 'Thresh', 'Leona'].includes(champion.id)) score += 22
      if (['Ahri', 'Jinx', 'Orianna', 'Rell', 'Nautilus'].includes(champion.id)) score += 13
      if (enemyChampionIds.includes(champion.id)) score -= 20
      return {
        champion,
        score: clamp(score, 0, 99),
        reason:
          score >= 65
            ? 'High draft pressure and flexible pick order — deny the comfort option.'
            : 'Reasonable comfort ban when no confirmed counter is visible.',
      }
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
}
