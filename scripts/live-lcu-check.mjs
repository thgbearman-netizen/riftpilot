// Real local-client smoke check. Run with:
//   node --experimental-transform-types scripts/live-lcu-check.mjs
// Optional:
//   node --experimental-transform-types scripts/live-lcu-check.mjs --nudge
// The nudge flag sends a real OS-level cursor/right-click attempt; use only while a game is in progress.
import os from 'node:os'
import path from 'node:path'
import { LcuService } from '../apps/desktop/src/main/lcu/service.ts'
import { LcuAutomationService } from '../apps/desktop/src/main/lcu/automation.ts'

const lcu = new LcuService()
const live = await lcu.live()
const pages = await lcu.getRunePages()
const current = pages.find((page) => page.current) ?? null
const lobby = live.lobby ?? null
const restrictionText = lobby ? JSON.stringify({ restrictions: lobby.restrictions ?? null, warnings: lobby.warnings ?? null, queueRestrictions: lobby.queueRestrictions ?? null }) : ''
const penalty = /leaver|dodge|penalt|low.?priority|queue.?delay|restriction/i.test(restrictionText) ? restrictionText.slice(0, 300) : null

console.log(JSON.stringify({
  connected: live.connected,
  phase: live.phase,
  readyCheck: live.readyCheck,
  game: live.gameProcess,
  champSelect: live.champSelect ? {
    phase: live.champSelect.phase,
    timeLeft: live.champSelect.timeLeft,
    localPlayerCellId: live.champSelect.localPlayerCellId,
    actions: live.champSelect.actions.filter((action) => action.actorCellId === live.champSelect?.localPlayerCellId),
    myTeam: live.champSelect.myTeam,
  } : null,
  currentRunePage: current ? { id: current.id, name: current.name, current: current.current, recommendationChampionId: current.recommendationChampionId } : null,
  lobby: lobby ? {
    queueId: (lobby.gameConfig ?? {}).queueId ?? null,
    isCustom: Boolean(lobby.isCustom),
    restrictions: lobby.restrictions ?? null,
    warnings: lobby.warnings ?? null,
    queueRestrictions: lobby.queueRestrictions ?? null,
  } : null,
  penalty,
}, null, 2))

if (process.argv.includes('--nudge')) {
  const automation = new LcuAutomationService(lcu, path.join(os.tmpdir(), 'riftpilot-live-check'), () => {}, () => {})
  const result = await automation.runAction({ type: 'afk-nudge' })
  console.log(JSON.stringify({ nudge: { ok: result.ok, message: result.message, afk: result.state.afk } }, null, 2))
  automation.stop()
}
