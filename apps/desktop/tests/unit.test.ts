import { describe, expect, it, beforeEach } from 'vitest'
import { championById, champions, championsForRole, setChampionData } from '@riftpilot/shared/champions'
import type { GameDataBootstrap } from '@riftpilot/shared/server-api'
import { formatCompact, formatDuration, getErrorMessage, initials, kda, queueLabel } from '../src/renderer/src/lib/utils'

const gameData: GameDataBootstrap = {
  version: '16.23.1',
  fetchedAt: new Date().toISOString(),
  champions: [
    { id: 'Ahri', key: 103, name: 'Ahri', title: 'the Nine-Tailed Fox', tags: ['Mage', 'Assassin'], roles: ['MID'], difficulty: 'Moderate', blurb: 'A fox.', accent: '#d96b9b', secondary: '#54204b', damageType: 'AP', archetype: 'Mage Assassin', squareUrl: '/ahri.png', splashUrl: '/ahri-splash.jpg' },
    { id: 'Leona', key: 89, name: 'Leona', title: 'the Radiant Dawn', tags: ['Tank', 'Support'], roles: ['SUPPORT'], difficulty: 'Low', blurb: 'A sun.', accent: '#e3bb68', secondary: '#3b3017', damageType: 'AP', archetype: 'Tank Support', squareUrl: '/leona.png', splashUrl: '/leona-splash.jpg' },
  ],
  runeStyles: [],
  items: [],
  summonerSpells: [],
}

beforeEach(() => setChampionData(gameData))

describe('renderer utilities', () => {
  it('formats game values without inventing data', () => {
    expect(formatDuration(185)).toBe('3:05')
    expect(formatCompact(12_400)).toBe('12K')
    expect(kda(10, 2, 8)).toBe('9.00')
    expect(queueLabel('RANKED_SOLO')).toBe('Ranked Solo')
    expect(initials('E2E Alpha')).toBe('EA')
  })

  it('normalizes IPC error messages', () => {
    expect(getErrorMessage(new Error("Error invoking remote method 'x': Error: Unauthorized"))).toBe('Unauthorized')
  })
})

describe('live champion registry', () => {
  it('loads champions only from game data', () => {
    expect(champions).toHaveLength(2)
    expect(championById.get('Ahri')?.name).toBe('Ahri')
    expect(championsForRole('SUPPORT').map((champion) => champion.id)).toEqual(['Leona'])
    expect(championById.get('Kaisa')).toBeUndefined()
  })
})
