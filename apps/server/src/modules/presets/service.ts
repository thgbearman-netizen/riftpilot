import { and, eq } from 'drizzle-orm'
import type { Role, RunePreset, RunePresetInput } from '@riftpilot/shared'
import type { DatabaseHandle } from '../../db/client.ts'
import { runePresets } from '../../db/schema.ts'
import { conflict, notFound } from '../../lib/errors.ts'

function mapRow(row: typeof runePresets.$inferSelect): RunePreset {
  return {
    id: row.id,
    userId: row.userId,
    championId: row.championId,
    role: row.role as Role,
    name: row.name,
    primaryTree: row.primaryTree,
    secondaryTree: row.secondaryTree,
    primarySelections: row.primarySelections,
    secondarySelections: row.secondarySelections,
    shards: row.shards,
    summonerSpells: row.summonerSpells,
    isFavorite: false,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export class PresetService {
  constructor(private readonly database: DatabaseHandle) {}

  async list(userId: string): Promise<RunePreset[]> {
    const rows = await this.database.db
      .select()
      .from(runePresets)
      .where(eq(runePresets.userId, userId))
      .orderBy(runePresets.updatedAt)
    return rows.map(mapRow).reverse()
  }

  async save(userId: string, input: RunePresetInput): Promise<RunePreset> {
    if (input.id) {
      const existing = await this.database.db
        .select()
        .from(runePresets)
        .where(and(eq(runePresets.id, input.id), eq(runePresets.userId, userId)))
        .limit(1)
      if (!existing[0]) throw notFound('Preset not found.')
      try {
        const [updated] = await this.database.db
          .update(runePresets)
          .set({
            championId: input.championId,
            role: input.role,
            name: input.name,
            primaryTree: input.primaryTree,
            secondaryTree: input.secondaryTree,
            primarySelections: input.primarySelections,
            secondarySelections: input.secondarySelections,
            shards: input.shards,
            summonerSpells: input.summonerSpells,
            updatedAt: new Date(),
          })
          .where(eq(runePresets.id, input.id))
          .returning()
        if (!updated) throw notFound('Preset not found.')
        return mapRow(updated)
      } catch (error) {
        if ((error as { code?: string }).code === '23505') throw conflict('A preset with that name already exists.', 'preset_name_exists')
        throw error
      }
    }
    try {
      const [created] = await this.database.db
        .insert(runePresets)
        .values({
          userId,
          championId: input.championId,
          role: input.role,
          name: input.name,
          primaryTree: input.primaryTree,
          secondaryTree: input.secondaryTree,
          primarySelections: input.primarySelections,
          secondarySelections: input.secondarySelections,
          shards: input.shards,
          summonerSpells: input.summonerSpells,
        })
        .returning()
      if (!created) throw new Error('Preset insert returned no row.')
      return mapRow(created)
    } catch (error) {
      if ((error as { code?: string }).code === '23505') throw conflict('A preset with that name already exists.', 'preset_name_exists')
      throw error
    }
  }

  async remove(userId: string, presetId: string): Promise<void> {
    const result = await this.database.db
      .delete(runePresets)
      .where(and(eq(runePresets.id, presetId), eq(runePresets.userId, userId)))
      .returning({ id: runePresets.id })
    if (!result.length) throw notFound('Preset not found.')
  }
}
