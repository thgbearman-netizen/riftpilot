import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bookmark, Info, Loader2, LockKeyhole, Search, Sparkles, Trash2, Wand2 } from 'lucide-react'
import { toast } from 'sonner'
import type { Champion, Role, RunePreset } from '@shared/types'
import { championById, championsForRole } from '@shared/champions'
import { useActiveAccount, useAppStore } from '../store/app-store'
import { Button } from '../components/ui/Button'
import { Badge } from '../components/ui/Badge'
import { Input, Select } from '../components/ui/Input'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card'
import { ChampionSquare } from '../components/rift/ChampionArt'
import { NoRiotIdentity } from '../components/rift/NoRiotIdentity'
import { useChampionInsights } from '../hooks/use-champion-insights'
import { cn, getErrorMessage, roleLabel } from '../lib/utils'

const ROLES: Role[] = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']
const SHARD_OPTIONS = ['Adaptive Force', 'Attack Speed', 'Ability Haste', 'Move Speed', 'Health Scaling', 'Tenacity']

interface RuneDraft {
  primaryTree: string
  secondaryTree: string
  primarySelections: string[]
  secondarySelections: string[]
  shards: string[]
  spells: string[]
}

export function RunesBuildsPage() {
  const active = useActiveAccount()
  const gameData = useAppStore((state) => state.gameData)
  const queryClient = useQueryClient()
  const [params] = useSearchParams()
  const [role, setRole] = useState<Role>((active?.preferredRoles[0] as Role | undefined) ?? 'MID')
  const [search, setSearch] = useState('')
  const [champion, setChampion] = useState<Champion | null>(null)
  const [draft, setDraft] = useState<RuneDraft | null>(null)
  const [presetName, setPresetName] = useState('')
  const [saving, setSaving] = useState(false)

  const styles = gameData?.runeStyles ?? []
  const spellNames = useMemo(() => gameData?.summonerSpells.map((spell) => spell.name) ?? [], [gameData])
  const roleChampions = useMemo(() => championsForRole(role).filter((item) => item.name.toLowerCase().includes(search.toLowerCase())), [role, search])
  const initialId = params.get('champion')

  useEffect(() => {
    if (champion || !roleChampions.length) return
    const initial = initialId ? championById.get(initialId) : championById.get(active?.favoriteChampions[0] ?? '')
    setChampion(initial && initial.roles.includes(role) ? initial : roleChampions[0]!)
  }, [champion, roleChampions, initialId, active?.favoriteChampions, role])

  const { data: insights } = useChampionInsights(active?.id, champion?.id)
  const { data: presets } = useQuery({
    queryKey: ['rune-presets'],
    queryFn: () => window.riftpilot.presets.list(),
    enabled: Boolean(active),
  })

  useEffect(() => {
    if (!champion || !styles.length) return
    const personal = insights?.runePages[0]
    const preferred = preferredTrees(champion, styles)
    const primary = personal && styles.some((style) => style.name === personal.primaryTree)
      ? styles.find((style) => style.name === personal.primaryTree)!
      : styles.find((style) => style.name === preferred.primary) ?? styles[0]!
    const secondary = personal && styles.some((style) => style.name === personal.secondaryTree && style.name !== primary.name)
      ? styles.find((style) => style.name === personal.secondaryTree)!
      : styles.find((style) => style.name === preferred.secondary && style.name !== primary.name) ?? styles.find((style) => style.name !== primary.name) ?? primary
    setDraft({
      primaryTree: primary.name,
      secondaryTree: secondary.name,
      primarySelections: validSelections(personal?.primarySelections, primary),
      secondarySelections: validSecondarySelections(personal?.secondarySelections, secondary),
      shards: ['Adaptive Force', 'Adaptive Force', 'Health Scaling'],
      spells: personalSpells(role, spellNames, insights?.spellPairs[0]?.spells),
    })
    setPresetName(`${champion.name} ${roleLabel(role)} · ${primary.name}`)
  }, [champion?.id, role, styles, spellNames, insights])

  if (!active) return <NoRiotIdentity title="Link an identity to prepare rune and build presets" />
  if (!champion || !draft) return <div className="flex h-[60vh] items-center justify-center"><Loader2 size={20} className="animate-spin text-[#ff8a8d]" /></div>

  const primary = styles.find((style) => style.name === draft.primaryTree) ?? styles[0]
  const secondary = styles.find((style) => style.name === draft.secondaryTree) ?? styles[1] ?? styles[0]
  if (!primary || !secondary) return <div className="rounded-2xl border border-white/[0.07] bg-panel p-6 text-xs text-[#7d869d]">Live rune data is unavailable.</div>

  const changePrimary = (name: string) => {
    const tree = styles.find((style) => style.name === name) ?? styles[0]!
    let nextSecondary = draft.secondaryTree
    if (nextSecondary === tree.name) nextSecondary = styles.find((style) => style.name !== tree.name)?.name ?? nextSecondary
    setDraft({ ...draft, primaryTree: tree.name, secondaryTree: nextSecondary, primarySelections: tree.keystones.slice(0, 1).map((rune) => rune.name).concat(tree.slots.map((slot) => slot.runes[0]!.name)) })
  }

  const changeSecondary = (name: string) => {
    const tree = styles.find((style) => style.name === name) ?? styles[1]!
    let nextPrimary = draft.primaryTree
    if (nextPrimary === tree.name) nextPrimary = styles.find((style) => style.name !== tree.name)?.name ?? nextPrimary
    setDraft({ ...draft, primaryTree: nextPrimary, secondaryTree: tree.name, secondarySelections: tree.slots.slice(0, 2).map((slot) => slot.runes[0]!.name) })
  }

  const save = async () => {
    setSaving(true)
    try {
      await window.riftpilot.presets.save({ championId: champion.id, role, name: presetName.trim(), primaryTree: draft.primaryTree, secondaryTree: draft.secondaryTree, primarySelections: draft.primarySelections.filter(Boolean), secondarySelections: draft.secondarySelections.filter(Boolean), shards: draft.shards.filter(Boolean), summonerSpells: draft.spells.filter(Boolean) })
      await queryClient.invalidateQueries({ queryKey: ['rune-presets'] })
    } catch (error) { toast.error(getErrorMessage(error)) } finally { setSaving(false) }
  }

  const loadPreset = (preset: RunePreset) => {
    const presetChampion = championById.get(preset.championId)
    if (presetChampion) setChampion(presetChampion)
    setRole(preset.role)
    setDraft({ primaryTree: preset.primaryTree, secondaryTree: preset.secondaryTree, primarySelections: preset.primarySelections, secondarySelections: preset.secondarySelections, shards: preset.shards.length ? preset.shards : ['Adaptive Force', 'Adaptive Force', 'Health Scaling'], spells: preset.summonerSpells })
    setPresetName(preset.name)
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#ff8a8d]">Live rune lab</div><h2 className="mt-1 font-display text-2xl font-black tracking-[-0.045em] text-white">Runes & builds</h2><p className="mt-1 max-w-2xl text-xs leading-relaxed text-[#858da4]">Live Data Dragon runes and spells, with your own cached match builds. Nothing is applied to the client.</p></div>
        <div className="flex items-center gap-2"><Badge tone="outline">Data Dragon {gameData?.version}</Badge><Badge tone="gold"><LockKeyhole size={10} /> Player-controlled</Badge></div>
      </div>

      <div className="grid grid-cols-[218px_1fr_310px] gap-4 max-2xl:grid-cols-[210px_1fr] max-xl:grid-cols-1">
        <Card className="max-h-[720px] overflow-hidden">
          <div className="border-b border-white/[0.055] p-2.5"><div className="relative"><Search size={12} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#68718a]" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find champion" className="h-8 pl-7 text-[11px]" /></div><div className="mt-2 flex flex-wrap gap-1">{ROLES.map((item) => <button key={item} onClick={() => { setRole(item); setChampion(null) }} className={cn('rounded px-1.5 py-1 text-[8px] font-bold', role === item ? 'bg-[#ff5a5f]/15 text-[#ffb1a8]' : 'text-[#7d869d] hover:bg-white/[0.04]')}>{roleLabel(item)}</button>)}</div></div>
          <div className="max-h-[610px] space-y-1 overflow-y-auto scrollbar-thin p-2">{roleChampions.map((item) => <button key={item.id} onClick={() => setChampion(item)} className={cn('flex w-full items-center gap-2 rounded-lg px-1.5 py-1.5 text-left transition', champion.id === item.id ? 'bg-[#ff5a5f]/10 text-white' : 'text-[#a1a9bf] hover:bg-white/[0.035]')}><ChampionSquare champion={item} className="h-8 w-8" /><div className="min-w-0"><div className="truncate text-[10px] font-semibold">{item.name}</div><div className="truncate text-[8px] text-[#68718a]">{item.archetype}</div></div></button>)}</div>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader className="border-b border-white/[0.055]"><div className="flex items-center gap-3"><ChampionSquare champion={champion} className="h-12 w-12" /><div><CardTitle>{champion.name} · {roleLabel(role)}</CardTitle><p className="mt-1 text-[10px] text-[#7d869d]">Live rune choices · saved to your backend profile</p></div></div><Badge tone="violet">{primary.name} / {secondary.name}</Badge></CardHeader>
            <CardContent className="space-y-4 pt-4">
              <div className="grid grid-cols-2 gap-3"><label className="block"><span className="mb-1.5 block text-[9px] font-bold uppercase tracking-[0.12em] text-[#9ba3b8]">Primary tree</span><Select value={draft.primaryTree} onChange={(event) => changePrimary(event.target.value)} className="h-9 text-xs">{styles.map((style) => <option key={style.name} value={style.name}>{style.name}</option>)}</Select></label><label className="block"><span className="mb-1.5 block text-[9px] font-bold uppercase tracking-[0.12em] text-[#9ba3b8]">Secondary tree</span><Select value={draft.secondaryTree} onChange={(event) => changeSecondary(event.target.value)} className="h-9 text-xs">{styles.filter((style) => style.name !== primary.name).map((style) => <option key={style.name} value={style.name}>{style.name}</option>)}</Select></label></div>

              <div className="rounded-2xl border border-white/[0.07] bg-gradient-to-br from-[#171326] to-[#0d0d14] p-4"><div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-[#ff5a5f]" /><span className="font-display text-sm font-bold text-white">{primary.name}</span><Badge tone="outline" className="ml-auto">Keystone + 3</Badge></div><div className="mt-3 flex gap-2">{primary.keystones.map((keystone) => { const selected = draft.primarySelections[0] === keystone.name; return <button key={keystone.id} onClick={() => { const next = [...draft.primarySelections]; next[0] = keystone.name; setDraft({ ...draft, primarySelections: next }) }} className={cn('flex flex-1 items-center gap-2 rounded-xl border p-2.5 text-left transition', selected ? 'border-[#ff5a5f]/35 bg-[#ff5a5f]/[0.12]' : 'border-white/[0.055] bg-black/20 hover:border-white/15')}>{keystone.iconUrl ? <img src={keystone.iconUrl} alt="" className="h-7 w-7 rounded" /> : <Sparkles size={12} />}<span className={cn('text-[10px] font-semibold', selected ? 'text-white' : 'text-[#a1a9bf]')}>{keystone.name}</span></button> })}</div><div className="mt-3 space-y-2">{primary.slots.map((slot, slotIndex) => <div key={slot.slot} className="flex items-center gap-2 rounded-xl border border-white/[0.045] bg-black/20 p-2"><span className="w-4 text-center font-mono text-[9px] text-[#68718a]">{slotIndex + 1}</span><div className="flex flex-1 flex-wrap gap-1.5">{slot.runes.map((rune) => { const selected = draft.primarySelections[slotIndex + 1] === rune.name; return <button key={rune.id} onClick={() => { const next = [...draft.primarySelections]; next[slotIndex + 1] = rune.name; setDraft({ ...draft, primarySelections: next }) }} title={rune.description} className={cn('flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[9px] font-medium transition', selected ? 'border-[#ff5a5f]/30 bg-[#ff5a5f]/15 text-[#ffb1a8]' : 'border-white/[0.06] text-[#7d869d] hover:border-white/15 hover:text-[#a1a9bf]')}>{rune.iconUrl ? <img src={rune.iconUrl} alt="" className="h-4 w-4 rounded-sm" /> : null}{rune.name}</button> })}</div></div>)}</div></div>

              <div className="rounded-2xl border border-white/[0.07] bg-gradient-to-br from-[#101a26] to-[#0d0d14] p-4"><div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-[#57e2c2]" /><span className="font-display text-sm font-bold text-white">{secondary.name}</span><Badge tone="outline" className="ml-auto">Choose 2</Badge></div><div className="mt-3 space-y-2">{secondary.slots.slice(0, 2).map((slot, slotIndex) => <div key={slot.slot} className="flex items-center gap-2 rounded-xl border border-white/[0.045] bg-black/20 p-2"><span className="w-4 text-center font-mono text-[9px] text-[#68718a]">{slotIndex + 1}</span><div className="flex flex-1 flex-wrap gap-1.5">{slot.runes.map((rune) => { const selected = draft.secondarySelections[slotIndex] === rune.name; return <button key={rune.id} onClick={() => { const next = [...draft.secondarySelections]; next[slotIndex] = rune.name; setDraft({ ...draft, secondarySelections: next }) }} title={rune.description} className={cn('flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[9px] font-medium transition', selected ? 'border-[#57e2c2]/30 bg-[#57e2c2]/10 text-[#57e2c2]' : 'border-white/[0.06] text-[#7d869d] hover:border-white/15 hover:text-[#a1a9bf]')}>{rune.iconUrl ? <img src={rune.iconUrl} alt="" className="h-4 w-4 rounded-sm" /> : null}{rune.name}</button> })}</div></div>)}</div></div>

              <div><div className="mb-2 flex items-center justify-between"><span className="text-[9px] font-bold uppercase tracking-[0.12em] text-[#9ba3b8]">Stat shards</span><span className="text-[9px] text-[#68718a]">3 slots</span></div><div className="grid grid-cols-3 gap-2">{[0, 1, 2].map((index) => <Select key={index} value={draft.shards[index] ?? ''} onChange={(event) => { const next = [...draft.shards]; next[index] = event.target.value; setDraft({ ...draft, shards: next }) }} className="h-9 text-[10px]"><option value="">Choose shard</option>{SHARD_OPTIONS.map((shard) => <option key={shard} value={shard}>{shard}</option>)}</Select>)}</div></div>
              <div><div className="mb-2 text-[9px] font-bold uppercase tracking-[0.12em] text-[#9ba3b8]">Summoner spells</div><div className="grid grid-cols-2 gap-2">{[0, 1].map((index) => <Select key={index} value={draft.spells[index] ?? ''} onChange={(event) => { const next = [...draft.spells]; next[index] = event.target.value; setDraft({ ...draft, spells: next }) }} className="h-9 text-[10px]">{spellNames.map((spell) => <option key={spell} value={spell}>{spell}</option>)}</Select>)}</div></div>
            </CardContent>
          </Card>

          <Card><CardHeader><CardTitle>Save this rune page</CardTitle><Bookmark size={16} className="text-[#ff8a8d]" /></CardHeader><CardContent className="pt-3"><div className="flex gap-2"><Input value={presetName} onChange={(event) => setPresetName(event.target.value)} placeholder="Preset name" className="text-xs" maxLength={60} /><Button variant="primary" onClick={() => void save()} disabled={saving || presetName.trim().length < 2}>{saving ? <Loader2 size={14} className="animate-spin" /> : <Bookmark size={14} />} Save</Button></div><p className="mt-2 text-[9px] leading-relaxed text-[#7d869d]">Saved to PostgreSQL through the RiftPilot backend. No client action is performed.</p></CardContent></Card>
        </div>

        <aside className="space-y-4">
          <Card><CardHeader><CardTitle>Your cached builds</CardTitle><Wand2 size={15} className="text-[#ffc94a]" /></CardHeader><CardContent className="space-y-2 pt-3">{insights?.builds.length ? insights.builds.map((build, index) => <div key={`${build.items.map((item) => item.id).join('-')}-${index}`} className="rounded-xl border border-white/[0.055] bg-white/[0.018] p-2.5"><div className="flex flex-wrap gap-1">{(build.items ?? []).map((item) => <span key={`${item.id}-${item.name}`} title={item.name} className="flex h-7 w-7 items-center justify-center rounded border border-white/[0.07] bg-black/20">{item.iconUrl ? <img src={item.iconUrl} alt={item.name} className="h-5 w-5 rounded" loading="lazy" /> : <span className="text-[7px] text-[#7d869d]">{item.name.slice(0, 1)}</span>}</span>)}</div><div className="mt-1.5 text-[9px] text-[#7d869d]">{build.games} game{build.games === 1 ? '' : 's'} · {build.winRate}% win rate</div></div>) : <div className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[10px] text-[#7d869d]">No cached final builds for {champion.name} yet. Sync a Riot account to populate this from Match-V5 data.</div>}</CardContent></Card>
          <Card><CardHeader><CardTitle>Spell pairs</CardTitle><Sparkles size={15} className="text-[#57e2c2]" /></CardHeader><CardContent className="space-y-2 pt-3">{insights?.spellPairs.length ? insights.spellPairs.map((pair) => <div key={pair.spells.join('-')} className="flex items-center justify-between rounded-lg border border-white/[0.05] bg-white/[0.015] px-2.5 py-2 text-[10px]"><span className="text-[#a1a9bf]">{pair.spells.join(' + ')}</span><span className="text-[#7d869d]">{pair.games}g · {pair.winRate}%</span></div>) : <div className="text-[10px] text-[#7d869d]">No games with spell data yet.</div>}</CardContent></Card>
          <Card><CardHeader><CardTitle>Saved presets</CardTitle><Badge tone="outline">{presets?.length ?? 0}</Badge></CardHeader><CardContent className="space-y-2 pt-3">{(presets ?? []).map((preset) => <div key={preset.id} className="group rounded-xl border border-white/[0.055] bg-white/[0.018] p-2.5"><button onClick={() => loadPreset(preset)} className="w-full text-left"><div className="truncate text-[10px] font-semibold text-white">{preset.name}</div><div className="mt-0.5 text-[9px] text-[#7d869d]">{preset.championId} · {roleLabel(preset.role)} · {preset.primaryTree}/{preset.secondaryTree}</div></button><div className="mt-1.5 flex justify-end"><button onClick={() => void (async () => { try { await window.riftpilot.presets.remove(preset.id); await queryClient.invalidateQueries({ queryKey: ['rune-presets'] }) } catch (error) { toast.error(getErrorMessage(error)) } })()} className="rounded p-1 text-[#7d869d] opacity-0 transition hover:bg-[#ff5a5f]/10 hover:text-[#ff8a8d] group-hover:opacity-100" aria-label="Delete preset"><Trash2 size={11} /></button></div></div>)}{!presets?.length ? <div className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[10px] text-[#7d869d]">No saved rune presets yet.</div> : null}</CardContent></Card>
          <Card className="border-[#ffc94a]/15 bg-[#ffc94a]/[0.035]"><CardContent className="p-4"><div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.14em] text-[#ffc94a]"><Info size={11} /> Data source</div><p className="mt-2 text-[10px] leading-relaxed text-[#858da4]">Rune icons and item metadata come from live Data Dragon {gameData?.version}. Builds and win rates come from your cached official matches, not synthetic paper builds.</p></CardContent></Card>
        </aside>
      </div>
    </div>
  )
}

function preferredTrees(champion: Champion, styles: Array<{ name: string }>): { primary: string; secondary: string } {
  const has = (name: string) => styles.some((style) => style.name === name)
  if (champion.tags.includes('Tank')) return { primary: has('Resolve') ? 'Resolve' : styles[0]!.name, secondary: has('Inspiration') ? 'Inspiration' : styles[1]!.name }
  if (champion.damageType === 'AP') return { primary: has('Domination') ? 'Domination' : styles[0]!.name, secondary: has('Sorcery') ? 'Sorcery' : styles[1]!.name }
  if (champion.tags.includes('Marksman')) return { primary: has('Precision') ? 'Precision' : styles[0]!.name, secondary: has('Inspiration') ? 'Inspiration' : styles[1]!.name }
  return { primary: has('Precision') ? 'Precision' : styles[0]!.name, secondary: has('Resolve') ? 'Resolve' : styles[1]!.name }
}

function validSelections(names: string[] | undefined, style: { keystones: Array<{ name: string }>; slots: Array<{ runes: Array<{ name: string }> }> }): string[] {
  const valid = new Set([...style.keystones.map((rune) => rune.name), ...style.slots.flatMap((slot) => slot.runes.map((rune) => rune.name))])
  const selected = (names ?? []).filter((name) => valid.has(name))
  const fallback = [style.keystones[0]?.name, ...style.slots.map((slot) => slot.runes[0]?.name)].filter((name): name is string => Boolean(name))
  return fallback.map((name, index) => selected[index] ?? name)
}

function validSecondarySelections(names: string[] | undefined, style: { slots: Array<{ runes: Array<{ name: string }> }> }): string[] {
  const valid = new Set(style.slots.flatMap((slot) => slot.runes.map((rune) => rune.name)))
  const selected = (names ?? []).filter((name) => valid.has(name))
  const fallback = style.slots.slice(0, 2).map((slot) => slot.runes[0]?.name).filter((name): name is string => Boolean(name))
  return fallback.map((name, index) => selected[index] ?? name)
}

function personalSpells(role: Role, spells: string[], personal?: string[]): string[] {
  if (personal?.length) return personal.slice(0, 2)
  const has = (name: string) => spells.find((spell) => spell.toLowerCase() === name.toLowerCase())
  const flash = has('Flash') ?? spells[0] ?? ''
  const secondary = role === 'JUNGLE' ? has('Smite') : role === 'ADC' ? has('Heal') : role === 'SUPPORT' ? has('Ignite') : has('Teleport')
  return [flash, secondary ?? spells[1] ?? ''].filter(Boolean)
}
