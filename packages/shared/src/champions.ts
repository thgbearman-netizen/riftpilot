import type { Champion, Role } from './types'
import type { GameDataBootstrap, StaticChampionArt } from './server-api'

export let champions: Champion[] = []
export const championById = new Map<string, Champion>()

const ROLES: Role[] = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']

function toRole(values: string[]): Role[] {
  const roles = values.filter((value): value is Role => ROLES.includes(value as Role))
  return roles.length ? roles : ['MID']
}

function mapChampion(item: StaticChampionArt): Champion {
  return {
    id: item.id,
    key: item.key,
    name: item.name,
    title: item.title,
    roles: toRole(item.roles),
    difficulty: item.difficulty === 'High' || item.difficulty === 'Low' ? item.difficulty : 'Moderate',
    tags: item.tags,
    accent: item.accent,
    secondary: item.secondary,
    damageType: item.damageType === 'AD' || item.damageType === 'AP' ? item.damageType : 'Mixed',
    archetype: item.archetype,
    splashUrl: item.splashUrl,
    squareUrl: item.squareUrl,
    blurb: item.blurb,
  }
}

export function setChampionData(data: GameDataBootstrap): void {
  champions = data.champions.map(mapChampion)
  championById.clear()
  for (const champion of champions) championById.set(champion.id, champion)
}

export function championsForRole(role: Role): Champion[] {
  return champions.filter((champion) => champion.roles.includes(role))
}

export function championName(id: string): string {
  return championById.get(id)?.name ?? id
}

export function getChampion(id: string): Champion | null {
  return championById.get(id) ?? null
}
