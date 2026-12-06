# LCU Autopilot

RiftPilot's autopilot is an optional, opt-in, local-only controller for the League client. It uses Riot's unsupported **League Client Update (LCU)** API, discovered from the running `LeagueClientUx` process. It does not use the official Riot API, does not require a Riot API key, and never sends the LCU token off the machine.

> Riot does not document or support the LCU API. Endpoints and payloads can change without notice. Automation can violate Riot's terms and can affect your account. The master arm switch is off by default. Use only on accounts you own.

## Modules

| Module | Default | What it does |
| --- | --- | --- |
| Master arm | off | Final gate. No automatic action runs while this is off. |
| Auto accept | on | Accepts a ready check after the configured delay. |
| Auto pick | on | Locks the first available champion from your priority list, then the first pickable champion. |
| Auto ban | on | Bans the first available champion from your ban list. Does nothing when the list is empty. |
| Auto runes | on | Selects the client's recommendation for the locked champion, or creates a role-based RiftPilot page when no recommendation exists. |
| AFK guard | off | macOS/Windows OS-level cursor nudge and best-effort right-click while a game is in progress. |
| Auto queue | off | Creates/searches the selected queue when no lobby exists or the existing lobby matches the selected queue. |
| Auto exit | off | Closes the League game process after a post-game result when the win/loss rule matches. |

Manual buttons in the **Autopilot** page use the same local API and are available while the master arm is off.

## Live detection plan

The main process runs a single non-overlapping poll every **1.2 seconds**.

1. **Credential discovery**
   - Read the League lockfile candidates exposed by the platform adapter.
   - On macOS, inspect `ps -ww -axo pid=,command=` for `LeagueClientUx`; read `--app-port` and `--remoting-auth-token`.
   - On Windows, inspect the process command line through PowerShell.
   - Cache the credentials for 15 seconds.
   - Invalidate the cache on HTTP 401/403, connection error, timeout, or a failed request. The next poll rediscovers the current client.
2. **Game process discovery**
   - Match `LeagueofLegends` processes and exclude `LeagueClient`, `LeagueClientUx`, and helper processes.
   - Parse `-GameID=<id>` and keep the executable path and PID.
   - The state is emitted to the renderer as `game.running`, `game.pid`, `game.path`, `game.gameId`, and `game.detectedAt`.
3. **LCU state read**
   - Gameflow phase
   - Ready check
   - Champion-select session
   - Lobby
   - Gameflow session
4. **State machine**
   - Runs only when the master arm is on.
   - Emits a renderer event only when the meaningful state changes, or every 5 seconds as a heartbeat.

## AFK guard

The AFK guard is not an LCU gameplay API; the LCU cannot move a champion. It uses local OS input only while the game process is detected and the phase is `InProgress`.

- **macOS:** `CGWarpMouseCursorPosition` moves the cursor; `CGEventPost` attempts a right-click. Cursor warping works without extra permission, but the right-click requires RiftPilot (or Terminal in development) to be enabled under **System Settings → Privacy & Security → Accessibility**. The UI reports `ax: false` honestly when the click may be ignored.
- **Windows:** PowerShell calls `user32.dll` `SetCursorPos` and `mouse_event` for the same nudge/right-click path. Input injection runs as the signed-in user.
- The interval and click X/Y are configurable. Keep the game window frontmost; the guard activates the game first where the platform allows it.
- This is gameplay input automation and may violate Riot's rules. It is off by default.

## Penalty detection

RiftPilot reads lobby restrictions/warnings and game-dodge state from the local session, and parses matchmaking errors for leaver, dodge, low-priority, queue-delay, or restriction text. Active penalties are surfaced in the unified Client header and sidebar card with the raw reason and an approximate remaining time when the message contains one.

## Endpoint map

All requests use HTTP Basic auth with username `riot` and the token read from the local client process. TLS verification is disabled only for `127.0.0.1`.

| Capability | Method | Endpoint | Notes |
| --- | --- | --- | --- |
| Phase | GET | `/lol-gameflow/v1/gameflow-phase` | `None`, `Lobby`, `Matchmaking`, `ReadyCheck`, `ChampSelect`, `InProgress`, `WaitingForStats`, `PreEndOfGame`, `EndOfGame` |
| Session | GET | `/lol-gameflow/v1/session` | Queue, game ID, post-game context |
| Ready check | GET | `/lol-matchmaking/v1/ready-check` | `state` / `playerResponse`; 404 means not in a queue |
| Accept | POST | `/lol-matchmaking/v1/ready-check/accept` | No body |
| Decline | POST | `/lol-matchmaking/v1/ready-check/decline` | Exposed in the service, not armed by default |
| Champion select | GET | `/lol-champ-select/v1/session` | Actions, timer, teams, bans, local cell |
| Pickable champions | GET | `/lol-champ-select/v1/pickable-champion-ids` | Used to filter priority lists |
| Champion summary | GET | `/lol-game-data/assets/v1/champion-summary.json` | Champion names and role tags for rune naming |
| Rune pages | GET | `/lol-perks/v1/pages` | Current pages and client recommendations |
| Create rune page | POST | `/lol-perks/v1/pages` | Fallback role-based page when the client has no recommendation |
| Select rune page | PUT | `/lol-perks/v1/currentpage` | Makes the chosen page current (raw page id body) |
| Hover or lock | PATCH | `/lol-champ-select/v1/session/actions/{actionId}` | Body `{ "championId": 1, "completed": true }` |
| Lobby | GET | `/lol-lobby/v2/lobby` | Queue, members, custom flag |
| Create lobby | POST | `/lol-lobby/v2/lobby` | Body `{ "queueId": 400 }` |
| Start search | POST | `/lol-lobby/v2/lobby/matchmaking/search` | Enters `Matchmaking` |
| Leave lobby | DELETE | `/lol-lobby/v2/lobby` | Used by manual control and queue replacement |
| Start custom | POST | `/lol-lobby/v1/lobby/custom/start-champ-select` | Starts the current custom lobby's champion select |
| Recent matches | GET | `/lol-match-history/v1/products/lol/{puuid}/matches?begIndex=0&endIndex=5` | Used to read the result of the finished game |
| Summoner | GET | `/lol-summoner/v1/current-summoner` | Cached for 60 seconds for the local PUUID |

## State machine

| Phase | Auto accept | Auto pick/ban | Auto queue | Auto exit |
| --- | --- | --- | --- | --- |
| `None` | - | - | Creates and searches when armed | - |
| `Lobby` | - | - | Searches only when no lobby exists or the lobby queue matches the selected queue; never deletes a custom lobby | - |
| `Matchmaking` | - | - | Waits | - |
| `ReadyCheck` | Accepts when `state=InProgress` and `playerResponse!=Accepted`, after `acceptDelayMs` | - | - | - |
| `ChampSelect` | - | Finds the local in-progress action and sends a completed PATCH; then applies the champion rune page | - | - |
| `InProgress` | - | - | - | Tracks the game ID and PID |
| `WaitingForStats` / `PreEndOfGame` / `EndOfGame` | - | - | - | Waits `exitDelayMs`, reads the match result, closes the game process if the win/loss rule matches |

### Auto accept

1. Phase must be `ReadyCheck`.
2. `state` must be `InProgress`.
3. `playerResponse` must not be `Accepted`.
4. Wait `acceptDelayMs` after first seeing the ready check.
5. POST accept. Retry no faster than every 2 seconds if the client does not update.
6. Stop while the master arm is off or `autoAccept` is off.

### Auto pick and ban

1. Read the champion-select session.
2. Find actions owned by `localPlayerCellId` where `isInProgress` and `completed` is false.
3. Build the blocked set from current bans, all selected champions, and both teams.
4. Ban: first configured ban champion that is pickable and not blocked. Empty ban list means no ban action.
5. Pick: first configured pick champion that is pickable and not blocked. If none, use the first pickable champion.
6. PATCH the action with `{ championId, completed: true }`.
7. The action key and timestamp prevent repeated PATCHes in the same action and allow a bounded retry if the client rejects the first attempt.

### Auto runes

1. Wait until the local cell has a locked champion.
2. Prefer a rune page whose `recommendationChampionId` matches the champion.
3. Otherwise reuse a page named `RiftPilot - <champion> - <ROLE>`.
4. Otherwise create a role-based page and select it with `PUT /lol-perks/v1/currentpage`.
5. Role presets: MID Sorcery/Inspiration, TOP Precision/Resolve, JUNGLE Precision/Domination, ADC Precision/Sorcery, SUPPORT Sorcery/Inspiration.

### Auto queue

1. Phase `None` with no lobby, or phase `Lobby`.
2. If no lobby exists, create it with the selected `queueId`, then start search.
3. If a lobby exists and its queue matches, start search.
4. If a lobby exists but is custom or has a different queue, do nothing automatically. Use **Queue now** to replace it explicitly.
5. Attempts are rate-limited to once every 5 seconds.

### Auto exit

1. Track `gameId`, PID, and start time while `InProgress`.
2. Enter a post-game phase and wait `exitDelayMs`.
3. Read the latest match history entry for the game ID.
4. `win=true` uses `exitOnWin`; `win=false` uses `exitOnLoss`.
5. If the result is still unavailable after 12 seconds, close only when both exit rules are enabled.
6. Send SIGTERM to the game process on macOS/Linux, or `taskkill /T /F` on Windows.

## Configuration file

The main process stores configuration at `<userData>/lcu-automation.json`.

```json
{
  "enabled": false,
  "autoAccept": true,
  "autoPick": true,
  "autoBan": true,
  "autoQueue": false,
  "autoRunes": true,
  "afkGuard": false,
  "afkIntervalMs": 20000,
  "afkClickX": 960,
  "afkClickY": 600,
  "autoExit": false,
  "exitOnWin": true,
  "exitOnLoss": true,
  "queueId": 400,
  "pickChampionIds": [],
  "banChampionIds": [],
  "acceptDelayMs": 350,
  "actionDelayMs": 800,
  "exitDelayMs": 5000
}
```

IPC surface:

| Channel | Direction | Purpose |
| --- | --- | --- |
| `lcu:automation` | renderer → main | Read the current state |
| `lcu:automation-update` | renderer → main | Patch and persist one or more settings |
| `lcu:action` | renderer → main | Run a manual action |
| `lcu:automation` | main → renderer | Push state changes |

## Boundaries

- The LCU token and Basic auth header stay in the Electron main process. They are never exposed to the renderer or sent over the network.
- The renderer only receives normalized state and action results.
- The app reports LCU endpoints as unsupported and keeps the master arm off by default.
- Do not use autopilot for unattended ranked play or account sharing. Riot's rules may prohibit automation, and account enforcement is outside RiftPilot's control.
