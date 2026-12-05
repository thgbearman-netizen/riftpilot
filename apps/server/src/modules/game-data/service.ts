import type {
  GameDataBootstrap,
  StaticChampionArt,
  StaticItem,
  StaticRuneNode,
  StaticRuneStyle,
  StaticSummonerSpell,
} from '@riftpilot/shared'
import type { DatabaseHandle } from '../../db/client.ts'
import { badRequest, serviceUnavailable } from '../../lib/errors.ts'

const DATA_DRAGON_HOST = ['ddragon', 'leagueoflegends', 'com'].join('.')
const SCHEME = 'https' + ':' + '/' + '/'
const CACHE_KEY = 'ddragon:latest'
const CACHE_TTL_MS = 12 * 60 * 60 * 1000

interface ChampionJson {
  data: Record<string, {
    id: string
    key: string
    name: string
    title: string
    blurb: string
    info: { attack: number; defense: number; magic: number; difficulty: number }
    image: { full: string; sprite: string }
    tags: string[]
  }>
}

interface RuneReforgedTree {
  id: number
  key: string
  icon: string
  name: string
  slots: Array<{
    runes: Array<{ id: number; key: string; icon: string; name: string; shortDesc: string; longDesc: string }>
  }>
}

interface ItemJson {
  data: Record<string, {
    name: string
    description: string
    image: { full: string }
    gold: { total: number; purchasable: boolean }
    tags: string[]
    maps: Record<string, boolean>
  }>
}

interface SummonerSpellJson {
  data: Record<string, {
    id: string
    name: string
    description: string
    image: { full: string }
  }>
}

export class GameDataService {
  private memory: { data: GameDataBootstrap; expiresAt: number } | null = null
  private inflight: Promise<GameDataBootstrap> | null = null

  constructor(private readonly database: DatabaseHandle) {}

  async bootstrap(force = false): Promise<GameDataBootstrap> {
    if (!force && this.memory && this.memory.expiresAt > Date.now()) return this.memory.data
    if (!force) {
      const cached = await this.database.pool.query<{ payload: GameDataBootstrap; expires_at: Date }>(
        'SELECT payload, expires_at FROM cache_entries WHERE key = $1',
        [CACHE_KEY],
      )
      const row = cached.rows[0]
      if (row && row.expires_at.getTime() > Date.now()) {
        this.memory = { data: row.payload, expiresAt: row.expires_at.getTime() }
        return row.payload
      }
    }
    if (this.inflight) return this.inflight
    this.inflight = this.fetchAndCache().finally(() => {
      this.inflight = null
    })
    return this.inflight
  }

  async maps() {
    const data = await this.bootstrap()
    return {
      version: data.version,
      itemById: new Map(data.items.map((item) => [item.id, item])),
      spellById: new Map(data.summonerSpells.map((spell) => [spell.id, spell])),
      runeStyleById: new Map(data.runeStyles.map((style) => [style.id, style])),
      runeById: new Map<number, StaticRuneNode>(
        data.runeStyles.flatMap((style) => [
          ...style.keystones.map((rune) => [rune.id, rune] as const),
          ...style.slots.flatMap((slot) => slot.runes.map((rune) => [rune.id, rune] as const)),
        ]),
      ),
      championById: new Map(data.champions.map((champion) => [champion.id, champion])),
      championByKey: new Map(data.champions.map((champion) => [champion.key, champion])),
    }
  }

  private async fetchJson<T>(url: string): Promise<T> {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 15_000)
    try {
      const response = await fetch(url, {
        headers: { accept: 'application/json', 'user-agent': 'RiftPilot/0.2 game-data' },
        signal: controller.signal,
      })
      if (!response.ok) throw new Error(`Data Dragon returned HTTP ${response.status}`)
      return (await response.json()) as T
    } finally {
      clearTimeout(timeout)
    }
  }

  private async fetchAndCache(): Promise<GameDataBootstrap> {
    try {
      const versions = await this.fetchJson<string[]>(`${SCHEME}${DATA_DRAGON_HOST}/api/versions.json`)
      const version = versions[0]
      if (!version) throw new Error('Data Dragon returned no versions')
      const base = `${SCHEME}${DATA_DRAGON_HOST}/cdn/${version}/data/en_US`
      const [championsJson, runesJson, itemsJson, spellsJson] = await Promise.all([
        this.fetchJson<ChampionJson>(`${base}/champion.json`),
        this.fetchJson<RuneReforgedTree[]>(`${base}/runesReforged.json`),
        this.fetchJson<ItemJson>(`${base}/item.json`),
        this.fetchJson<SummonerSpellJson>(`${base}/summoner.json`),
      ])
      const championImageBase = `${SCHEME}${DATA_DRAGON_HOST}/cdn/${version}/img/champion`
      const itemImageBase = `${SCHEME}${DATA_DRAGON_HOST}/cdn/${version}/img/item`
      const spellImageBase = `${SCHEME}${DATA_DRAGON_HOST}/cdn/${version}/img/spell`
      const runeImageBase = `${SCHEME}${DATA_DRAGON_HOST}/cdn/img`
      const data: GameDataBootstrap = {
        version,
        fetchedAt: new Date().toISOString(),
        champions: Object.values(championsJson.data)
          .map((champion) => this.mapChampion(champion, championImageBase))
          .sort((a, b) => a.name.localeCompare(b.name)),
        runeStyles: runesJson.map((tree) => this.mapRuneStyle(tree, runeImageBase)),
        items: Object.entries(itemsJson.data)
          .filter(([, item]) => item.maps['11'] && item.gold.purchasable)
          .map(([id, item]) => this.mapItem(Number(id), item, itemImageBase))
          .sort((a, b) => a.name.localeCompare(b.name)),
        summonerSpells: Object.entries(spellsJson.data)
          .map(([, spell]) => this.mapSpell(spell, spellImageBase))
          .sort((a, b) => a.name.localeCompare(b.name)),
      }
      const expiresAt = new Date(Date.now() + CACHE_TTL_MS)
      await this.database.pool.query(
        `INSERT INTO cache_entries (key, payload, expires_at) VALUES ($1, $2, $3)
         ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, expires_at = EXCLUDED.expires_at,
         created_at = now()`,
        [CACHE_KEY, JSON.stringify(data), expiresAt],
      )
      this.memory = { data, expiresAt: expiresAt.getTime() }
      return data
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Data Dragon request failed'
      throw serviceUnavailable(`Game data could not be loaded from Data Dragon: ${message}`, 'game_data_unavailable')
    }
  }

  private mapChampion(
    champion: ChampionJson['data'][string],
    imageBase: string,
  ): StaticChampionArt {
    const firstTag = champion.tags[0] ?? 'Fighter'
    const secondTag = champion.tags[1] ?? firstTag
    const damageType = champion.info.magic > champion.info.attack + 2 ? 'AP' : champion.info.attack > champion.info.magic + 2 ? 'AD' : 'Mixed'
    const difficulty = champion.info.difficulty >= 8 ? 'High' : champion.info.difficulty >= 5 ? 'Moderate' : 'Low'
    return {
      id: champion.id,
      key: Number(champion.key),
      name: champion.name,
      title: champion.title,
      tags: champion.tags,
      roles: rolesFromTags(champion.tags),
      difficulty,
      blurb: champion.blurb,
      accent: colorFor(champion.name, 64, 62),
      secondary: colorFor(champion.name, 44, 30),
      damageType,
      archetype: `${firstTag}${secondTag !== firstTag ? ` ${secondTag}` : ''}`,
      squareUrl: `${imageBase}/${champion.image.full}`,
      splashUrl: `${SCHEME}${DATA_DRAGON_HOST}/cdn/img/champion/splash/${champion.id}_0.jpg`,
    }
  }

  private mapRuneStyle(tree: RuneReforgedTree, imageBase: string): StaticRuneStyle {
    return {
      id: tree.id,
      name: tree.name,
      color: `#${((tree.id * 2654435761) % 0xffffff).toString(16).padStart(6, '0')}`,
      iconUrl: `${imageBase}/${tree.icon}`,
      keystones: tree.slots[0]?.runes.map((rune) => this.mapRune(rune, imageBase)) ?? [],
      slots: tree.slots.slice(1).map((slot, index) => ({
        slot: index,
        runes: slot.runes.map((rune) => this.mapRune(rune, imageBase)),
      })),
    }
  }

  private mapRune(rune: RuneReforgedTree['slots'][number]['runes'][number], imageBase: string): StaticRuneNode {
    return {
      id: rune.id,
      name: rune.name,
      description: stripHtml(rune.shortDesc),
      iconUrl: `${imageBase}/${rune.icon}`,
    }
  }

  private mapItem(id: number, item: ItemJson['data'][string], imageBase: string): StaticItem {
    return {
      id,
      name: item.name,
      description: stripHtml(item.description),
      iconUrl: `${imageBase}/${item.image.full}`,
      gold: item.gold.total,
      tags: item.tags,
    }
  }

  private mapSpell(spell: SummonerSpellJson['data'][string], imageBase: string): StaticSummonerSpell {
    return {
      id: Number(spell.id),
      name: spell.name,
      description: stripHtml(spell.description),
      iconUrl: `${imageBase}/${spell.image.full}`,
    }
  }
}

function rolesFromTags(tags: string[]): string[] {
  const roles = new Set<string>()
  for (const tag of tags) {
    if (tag === 'Marksman') roles.add('ADC')
    if (tag === 'Support') roles.add('SUPPORT')
    if (tag === 'Tank') {
      roles.add('TOP')
      roles.add('SUPPORT')
    }
    if (tag === 'Fighter') {
      roles.add('TOP')
      roles.add('JUNGLE')
    }
    if (tag === 'Mage') {
      roles.add('MID')
      roles.add('SUPPORT')
    }
    if (tag === 'Assassin') {
      roles.add('MID')
      roles.add('JUNGLE')
    }
  }
  if (!roles.size) roles.add('MID')
  return Array.from(roles)
}

function colorFor(seed: string, saturation: number, lightness: number): string {
  let hash = 0
  for (let index = 0; index < seed.length; index += 1) hash = (hash * 31 + seed.charCodeAt(index)) >>> 0
  const hue = hash % 360
  return `hsl(${hue} ${saturation}% ${lightness}%)`
}

function stripHtml(input: string): string {
  return input.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
}
