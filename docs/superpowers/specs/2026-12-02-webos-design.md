# Homebot web OS: design

Date: 2026-12-02. Status: approved.

## Intent
One Homebot app on this server where you read your files and run terminals and coding agents.
It looks and behaves like Homebot. It replaces the tmuxlab web page and, later, its APK.

## Goals
- Files, Terminal and Agents in one frame, with a file and a terminal side by side on wide screens.
- Every tmuxlab feature available, in Homebot's design.
- Terminal copy/paste, touch scrolling, volume-key scrolling and click-through keep working as they do now.
- Works on desktop and phone.

## Not goals
- No file editing, upload or delete in the file browser. Edit from the terminal.
- No draggable desktop windows.
- No new tmuxlab features during the move.

## Failure, even if it "works"
- A worse terminal than today.
- Reaching a shell without signing in, or from another website or a file opened in the library.
- Losing the current tmuxlab before the replacement is proven.

## Constraints
- Homebot runs in Docker behind Caddy (HTTPS, private certificate, port 18443). tmux runs on the host.
- Files are `/home/w1`, mounted read-only. Terminals run as the host user and can reach more than that.
- One Homebot passphrase unlocks everything (your choice).

## Approaches
| | Gives | Costs |
|---|---|---|
| A. Homebot frame, tmuxlab terminal screen inside | Less work, proven terminal | Extra panels look different |
| B. Embed all of tmuxlab | Quickest | An app inside an app |
| **C. Rebuild the UI in Homebot's React (chosen)** | One consistent app | Most work, regression risk |

You chose C.

## Architecture (my calls)
- **Engine:** the tmuxlab server stays on the host and keeps its REST and WebSocket API. Homebot's container
  cannot reach host tmux, and the existing tests keep covering it. Only its web page goes away, at the end.
- **UI:** new React code in the Homebot repo. `reader.js` is split into a shell (top bar, sidebar, routing)
  and a Files screen.
- **Terminal code:** xterm.js is driven imperatively, so the input, selection, touch and scroll code from
  `public/js/term.js` moves into plain modules with little change, wrapped by a React component.
  This is what limits the regression risk of C.
- **Proxy:** Caddy serves `/tmux/api/*` and `/tmux/ws`. It first asks Homebot whether the session cookie is
  valid, then adds a dedicated tmuxlab device key (in `.env`, revocable). The browser never holds the key.
  tmuxlab gains one change: accept the key from the `Authorization` header on WebSocket upgrades.
- **Open terminal here:** any folder can start a session in the matching host folder
  (`HOST_DOCS_ROOT` maps `/docs` to `/home/w1`).

## Look
Homebot's existing tokens: light by default with the dark toggle, violet primary, mint for live/running,
amber for "needs you", Inter, 8 to 14px radii, lucide icons, quiet cards. The default terminal theme matches
Homebot's code blocks; the other themes stay selectable. "Read-only" wording is changed where no longer true.

```
┌ homebot ── search ───────────────────── ☾ ┐
│ All files    │ README.md      │ api ● claude │
│ Terminal     │                │ $ …          │
│ Agents    1  │  (file reader) │ ❯ 1. Yes     │
│ SESSIONS     │                │              │
│ LIBRARY      │                │              │
└──────────────┴────────────────┴──────────────┘
Phone: one pane at a time, sidebar as a drawer, key bar under the terminal.
```
Search also finds sessions. Inside a terminal, Ctrl+K belongs to the shell (Ctrl+Shift+K searches).

## Security (done first)
1. Limit sign-in attempts (per address, with a delay and temporary lock).
2. Serve SVG and every raw file so it cannot run script as Homebot (sandbox policy header).
3. Reject WebSocket and write requests whose Origin is not Homebot's own.
4. Passphrase must be long and random; the app refuses terminal access if it is under 16 characters.
5. Lost device: sessions last 14 days and cannot be removed one by one. Changing `AUTH_SECRET` and
   restarting signs everyone out. Documented, no new screen.

## Phases (each one usable on its own)
Only this server is used, so the multiple-machines switcher is not rebuilt. Trying each known address of
this server stays (phase 5).
1. Security fixes.
2. Shell, proxy, terminal, sessions list, new/rename/close, open terminal here, side-by-side with a file.
3. Agents and their states, question indicator and Go, in-app and system notifications, Claude/Codex launcher
   and controls, session tabs, windows and panes, up to four views, key bar.
4. The rest: projects, Changes & PR, Repos, schedules, stacks, launchers, snippets, find, search output,
   send to several, restore, attach/dictate, dev server preview, watch links, phone alerts, settings, themes.
5. Android app: same app id and signing key, so it upgrades in place. It loads Homebot, trusts the Homebot
   root certificate, and tries each known address until one answers. Keeps volume keys and notifications.
6. Retire tmuxlab's page and close port 7681 to the network. Only after you say so.

Dropped because Homebot sign-in replaces them: device pairing QR, per-device keys screen, server token screen.
Phone alert "Open" links and watch links point at Homebot. A watch link works without sign-in and only
watches its one session. Dev server preview keeps today's behaviour (plain HTTP on its own port).

The tmuxlab repo, image and chart stay as they are; nothing is deleted.

## Access
Homebot answers today only to `homebot.local`. Caddy will also answer the server's LAN and Tailscale
addresses with the same private certificate, so access away from home keeps working.

## Testing and release
- Work on branch `webos`. Run it as a second stack on another port against a private tmux socket with fake
  agents. The live Homebot and your tmux sessions are not touched until you approve the switch.
- Automated: sign-in limit, file headers, Origin check, proxy auth (signed out gets nothing), folder mapping,
  plus browser checks of each phase on desktop and phone widths. tmuxlab's tests keep passing.
- By you: real phone, real Claude/Codex.
- Nothing is pushed, released or deployed without your yes. The Homebot repo is public, so this branch is
  not pushed before the security fixes are in.

## Left to the builder
Component and file layout, state handling, exact rate-limit numbers, order of features within a phase.
