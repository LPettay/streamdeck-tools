# Button changes for the state helper

Twelve buttons poll their state by starting a program (`cmd.exe` or `powershell.exe`). Each one moves to a **request** poll against the state helper, which starts nothing. Only the poll changes: the press action, the matchers, the icons, the titles and the interval stay exactly as they are.

Start the helper first (`scripts\state-helper\install.ps1`). A button pointed at a helper that is not running shows the yellow alert on every poll.

`<S>` below is `C:\Users\Lance\Documents\Personal\Projects\streamdeck-tools`. Keys are named column,row from the top left, starting at 0, as in the profile file.

| Key | Title | Poll today (terminal) | Every | New poll (request, GET, headers `{}`) | Every |
|-----|-------|-----------------------|-------|----------------------------------------|-------|
| 0,0 | Multiview / Program | `cmd.exe /c type "<S>\scripts\atem\state.json"` | 1 s | `http://127.0.0.1:840/atem/state` | 1 s |
| 0,1 | PC | `cmd.exe /c type "<S>\scripts\atem\state.json"` | 1 s | `http://127.0.0.1:840/atem/state` | 1 s |
| 1,1 | Gameboy | `cmd.exe /c type "<S>\scripts\atem\state.json"` | 1 s | `http://127.0.0.1:840/atem/state` | 1 s |
| 2,1 | N64 | `cmd.exe /c type "<S>\scripts\atem\state.json"` | 1 s | `http://127.0.0.1:840/atem/state` | 1 s |
| 3,1 | PS | `cmd.exe /c type "<S>\scripts\atem\state.json"` | 1 s | `http://127.0.0.1:840/atem/state` | 1 s |
| 0,3 | TV Mode | `cmd.exe /c type "<S>\scripts\current-mode.json"` | 5 s | `http://127.0.0.1:840/monitor/mode` | 5 s |
| 1,3 | TV Extend | `cmd.exe /c type "<S>\scripts\current-mode.json"` | 5 s | `http://127.0.0.1:840/monitor/mode` | 5 s |
| 2,3 | Extend All | `cmd.exe /c type "<S>\scripts\current-mode.json"` | 5 s | `http://127.0.0.1:840/monitor/mode` | 5 s |
| 3,3 | PC Only | `cmd.exe /c type "<S>\scripts\current-mode.json"` | 5 s | `http://127.0.0.1:840/monitor/mode` | 5 s |
| 4,1 | Projector | `powershell.exe -NoProfile -ExecutionPolicy Bypass -File "<S>\scripts\atem\projector-toggle.ps1" check` | 1 s | `http://127.0.0.1:840/projector` | 1 s |
| 5,0 | GAMING / Game Mode | `cmd.exe /c type "<S>\scripts\game-mode.state"` | 2 s | `http://127.0.0.1:840/game-mode` | 2 s |
| 5,1 | (audio follows display, no title) | `cmd.exe /c type "<S>\.claude\worktrees\audio-follow-display\scripts\audio-follow.state"` | 2 s | `http://127.0.0.1:840/audio-follow` | 2 s |

Not changed: the Dreo fan buttons (already request polls against `localhost:8401`) and Restart Stream Deck (its poll is switched off).

The URL says `127.0.0.1`, not `localhost`: the helper listens on that address only, and `localhost` can resolve to the IPv6 address first.

The audio-follow button reads the state file in the `audio-follow-display` worktree today, and the helper serves that same file. When the button is repointed at the main checkout (README, "Audio follows display"), change the `/audio-follow` entry in `scripts/state-helper/routes.js` with it.

## With the scripts

Stream Deck keeps the profile in memory and writes the profile file again while it is open, so it must be closed for this.

1. Quit Stream Deck (tray icon, Quit Stream Deck).
2. `node scripts\state-helper\apply-buttons.js` (add `--dry-run` first to see the twelve changes without writing).
3. Start Stream Deck.

The script refuses to run while `StreamDeck.exe` is running, changes only the polls in the table, and keeps the file as it was beside it as `manifest.json.before-state-helper`.

To go back: quit Stream Deck, `node scripts\state-helper\restore-buttons.js`, start Stream Deck. It puts back those polls from the kept copy and leaves any other change made since.

## By hand

For each key in the table, in the Stream Deck app:

1. Click the key. In its settings, find the polling section (the one with the interval slider).
2. Change the type from **terminal** to **request**.
3. URL: the one from the table. Method: **GET**. Leave headers and body as they are.
4. Leave the interval where it is.

To go back by hand, change the type back to **terminal**; the command from the table goes in the command field.
