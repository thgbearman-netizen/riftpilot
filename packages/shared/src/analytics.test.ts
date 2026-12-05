import { describe, expect, it } from 'vitest'
import { computePerformance, buildAnalystReport, answerAnalystQuestion } from './analytics'
import { recommendChampions } from './recommendations'
import { setChampionData } from './champions'
import type { ChampionPerformance, Match, MatchParticipant } from './types'

function participant(name: string, team: 'blue' | 'red', isPlayer = false): MatchParticipant {
  return {
    puuid: name.toLowerCase(),
    displayName: name,
    championId: 'Ahri',
    championName: 'Ahri',
    team,
    role: 'MID',
    level: 18,
    kills: 5,
    deaths: 2,
    assists: 8,
    cs: 210,
    gold: 12000,
    damage: 24000,
    damageTaken: 18000,
    visionScore: 22,
    wardsPlaced: 9,
    items: [],
    itemNames: [],
    summonerSpells: ['Flash', 'Ignite'],
    runes: { primaryTree: 'Domination', secondaryTree: 'Sorcery', keystone: 'Electrocute' },
    isPlayer,
  }
}

function match(index: number, win: boolean): Match {
  return {
    id: String(index),
    riotAccountId: 'a1',
    matchId: `NA1_${index}`,
    championId: 'Ahri',
    championName: 'Ahri',
    role: 'MID',
    queue: 'RANKED_SOLO',
    win,
    kills: win ? 9 : 3,
    deaths: win ? 2 : 7,
    assists: win ? 11 : 4,
    cs: 220,
    csPerMin: 6.8,
    gold: 13000,
    damage: 27000,
    damageShare: 31,
    visionScore: 24,
    gameDurationSeconds: 1980,
    playedAt: new Date(Date.now() - index * 3600000).toISOString(),
    patch: '14.24',
    summonerSpells: ['Flash', 'Ignite'],
    items: [],
    itemNames: [],
    runes: { primaryTree: 'Domination', secondaryTree: 'Sorcery', keystone: 'Electrocute' },
    participants: [participant('Demo', 'blue', true), participant('Enemy', 'red')],
    timeline: [],
    aiReview: { headline: '', summary: '', strengths: [], focusAreas: [], turningPoint: '' },
  }
}

setChampionData({
  version: 'test',
  fetchedAt: new Date().toISOString(),
  champions: [
    { id: 'Ahri', key: 103, name: 'Ahri', title: 'the Nine-Tailed Fox', tags: ['Mage'], roles: ['MID'], difficulty: 'Moderate', blurb: 'Test fixture', accent: '#d98cff', secondary: '#4b1d6f', damageType: 'AP', archetype: 'Burst Mage', squareUrl: '', splashUrl: '' },
    { id: 'Orianna', key: 61, name: 'Orianna', title: 'the Lady of Clockwork', tags: ['Mage'], roles: ['MID'], difficulty: 'High', blurb: 'Test fixture', accent: '#7ec8ff', secondary: '#1d3f6f', damageType: 'AP', archetype: 'Control Mage', squareUrl: '', splashUrl: '' },
    { id: 'Viktor', key: 112, name: 'Viktor', title: 'the Herald of the Arcane', tags: ['Mage'], roles: ['MID'], difficulty: 'Moderate', blurb: 'Test fixture', accent: '#e0a86b', secondary: '#5a3218', damageType: 'AP', archetype: 'Battle Mage', squareUrl: '', splashUrl: '' },
    { id: 'Yasuo', key: 157, name: 'Yasuo', title: 'the Unforgiven', tags: ['Fighter'], roles: ['MID'], difficulty: 'High', blurb: 'Test fixture', accent: '#86b7ff', secondary: '#22355c', damageType: 'AD', archetype: 'Skirmisher', squareUrl: '', splashUrl: '' },
    { id: 'Sylas', key: 517, name: 'Sylas', title: 'the Unshackled', tags: ['Mage'], roles: ['MID'], difficulty: 'High', blurb: 'Test fixture', accent: '#b8a2ff', secondary: '#35245c', damageType: 'AP', archetype: 'Skirmisher', squareUrl: '', splashUrl: '' },
  ],
  runeStyles: [],
  items: [],
  summonerSpells: [],
})

const matches = Array.from({ length: 10 }, (_, index) => match(index, (index + 1) % 3 !== 0))

describe('analytics', () => {
  it('computes a consistent ten-match summary', () => {
    const stats = computePerformance(matches)
    expect(stats.games).toBe(10)
    expect(stats.wins).toBe(7)
    expect(stats.winRate).toBe(70)
    expect(stats.championBreakdown[0]?.championName).toBe('Ahri')
  })

  it('generates a report grounded in the sample', () => {
    const report = buildAnalystReport(matches)
    expect(report.sampleSize).toBe(10)
    expect(report.summary).toContain('70%')
    expect(report.strengths.length).toBeGreaterThan(0)
  })

  it('answers questions using stored stats', () => {
    const answer = answerAnalystQuestion('How is my farm?', matches)
    expect(answer).toContain('CS/min')
    expect(answer).toContain('10')
  })
})

describe('recommendations', () => {
  it('ranks role champions and explains the choice', () => {
    const performances: ChampionPerformance[] = [
      {
        championId: 'Ahri',
        games: 8,
        wins: 6,
        losses: 2,
        winRate: 75,
        kills: 50,
        deaths: 20,
        assists: 70,
        kda: 6,
        masteryPoints: 140000,
        masteryLevel: 9,
        lastPlayedAt: null,
        roles: ['MID'],
      },
    ]
    const recs = recommendChampions({ role: 'MID', performances, limit: 3 })
    expect(recs).toHaveLength(3)
    expect(recs[0]?.champion.id).toBe('Ahri')
    expect(recs[0]?.score).toBeGreaterThan(60)
    expect(recs[0]?.reasons.length).toBeGreaterThan(0)
  })

  it('does not invent enemy picks', () => {
    const recs = recommendChampions({ role: 'SUPPORT', performances: [], enemyChampionIds: [] })
    expect(recs.every((rec) => rec.laneEdge === 'Unknown')).toBe(true)
  })
})
