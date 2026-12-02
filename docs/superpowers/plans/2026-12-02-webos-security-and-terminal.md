# Homebot Web OS, Plan 1: Security and Terminal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Homebot with a hardened sign-in and a working Terminal: sessions list, new/rename/close, open terminal here, and a file beside a terminal. Spec phases 1 and 2.

**Architecture:** The tmuxlab server stays on the host as the engine. Caddy serves `/tmux/api/*` and `/tmux/ws`, checks the Homebot session through `forward_auth`, and adds a tmuxlab device key. React in Homebot draws the UI; the terminal behaviour moves from tmuxlab's `public/js/term.js` into a framework-free module.

**Tech Stack:** Next.js 16.4.3, React 19.3.0, `@xterm/xterm` ^6.0.0, `@xterm/addon-fit` ^0.11.0, `@xterm/addon-web-links` ^0.12.0, Caddy 2, Node 24, `node --test`, `playwright-core` (dev).

**Spec:** `docs/superpowers/specs/2026-12-02-webos-design.md`

## Global Constraints

- Work only in `/home/wirin/homebot-library-webos` (branch `webos`). **Never switch branches in `/home/wirin/homebot-library`**: the live Caddy reads its `Caddyfile` from there.
- Do not restart, rebuild or stop the live containers (`homebot-reader`, `ignis-caddy`) or the `tmuxlab` service before Task 8. Never touch the user's tmux sessions; tests use a private socket.
- Nothing is pushed, released or deployed without the user's yes.
- Files stay read-only (`/docs:ro`). No file write, upload or delete.
- The browser never holds the tmuxlab key.
- Homebot look: existing CSS tokens in `app/globals.css` (violet primary, mint live, amber attention), Inter, radii 8 to 14px, lucide-react icons, light default with dark toggle, `prefers-reduced-motion` respected.
- Terminal access is refused while `DOCS_PASSWORD` is shorter than 16 characters.
- Commit messages end with the two attribution lines:
  `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` and
  `Claude-Session: https://claude.ai/code/session_01RQdxRBmgiV9kirk7uhYx4G`

## Review Focus

1. Sign-in expires or the user locks the library while a terminal is open: the page goes to sign-in instead of retrying forever (Task 4).
2. tmuxlab is down or restarting: Files keep working, Terminal says it cannot reach the server and recovers (Tasks 4, 6).
3. A session is closed from elsewhere while on screen: its pane closes with a message, no reconnect loop (Task 7).
4. Folder names with spaces, quotes or non-ASCII in "Open terminal here": the session starts in exactly that folder (Tasks 4, 7).
5. Homebot's `/` and Ctrl+K shortcuts must not take keys typed into a terminal (Task 7).

---

## File Structure

Homebot (`/home/wirin/homebot-library-webos`):

| File | Responsibility |
|---|---|
| `lib/ratelimit.js` | sign-in attempt limits |
| `lib/guard.js` | Origin check, terminal access decision |
| `lib/files.js` (modify) | headers for files that can carry script |
| `app/api/tmux-auth/route.js` | Caddy's `forward_auth` target |
| `lib/terminal/api.js` | calls to `/tmux/api`, WebSocket URL, host folder mapping |
| `lib/terminal/engine.js` | one xterm connected to one session |
| `lib/terminal/gestures.js` | wheel, touch and phone keyboard behaviour |
| `app/ui/shell.js` | top bar, sidebar, routing between Files and Terminal (from `app/reader.js`) |
| `app/ui/files.js` | folder grid and document viewer (from `app/reader.js`) |
| `app/ui/sessions.js` | sessions hook, list, new/rename/close dialogs |
| `app/ui/terminal-pane.js` | React wrapper around the engine |
| `app/terminal.css` | styles for the new parts |
| `Caddyfile`, `docker-compose.yml`, `.env.example`, `README.md` (modify) | proxy and deployment |
| `test/*.test.js`, `test/e2e.mjs`, `test/stage.sh` | checks |

tmuxlab (`/home/w1/tmuxlab`): `server.js` upgrade handler only, plus a test.

---

### Task 1: Sign-in limit

**Files:** Create `lib/ratelimit.js`, `test/ratelimit.test.js`. Modify `app/api/auth/login/route.js`, `app/login.js` (no change if it already shows `result.error`), `package.json` (`"test": "node --test test/"`).

**Interfaces:**
- Produces: `createLimiter({ perKey = 5, total = 50, windowMs = 900_000, now = Date.now }) -> { allowed(key): boolean, fail(key): void, succeed(key): void }`.

- [ ] **Step 1: Write the failing test** (`test/ratelimit.test.js`)

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLimiter } from '../lib/ratelimit.js';

test('locks one address after 5 failures and unlocks after 15 minutes', () => {
  let t = 0; const l = createLimiter({ now: () => t });
  for (let i = 0; i < 5; i++) { assert.equal(l.allowed('a'), true); l.fail('a'); }
  assert.equal(l.allowed('a'), false);
  assert.equal(l.allowed('b'), true);
  t = 900_001;
  assert.equal(l.allowed('a'), true);
});
test('50 failures across addresses lock everyone', () => {
  const l = createLimiter({ now: () => 0 });
  for (let i = 0; i < 50; i++) l.fail(`ip${i}`);
  assert.equal(l.allowed('new'), false);
});
test('success clears that address', () => {
  const l = createLimiter({ now: () => 0 });
  for (let i = 0; i < 4; i++) l.fail('a');
  l.succeed('a'); l.fail('a');
  assert.equal(l.allowed('a'), true);
});
```

- [ ] **Step 2:** Run `npm test`. Expected: FAIL, cannot find `lib/ratelimit.js`.
- [ ] **Step 3:** Implement `createLimiter` (in-memory Map of failure timestamps, pruned by window). `shortcut:` comment: counts reset when the container restarts.
- [ ] **Step 4:** In the login route: key is the first `x-forwarded-for` entry, else `'local'`. If not `allowed`, return 429 `{ error: 'Too many attempts. Wait 15 minutes and try again.' }`. On a wrong passphrase call `fail`, wait 500 ms, return the existing 401. On success call `succeed`.
- [ ] **Step 5:** Run `npm test`. Expected: 3 pass.
- [ ] **Step 6:** Commit `Limit sign-in attempts`.

### Task 2: Files cannot run script, requests from elsewhere are refused

**Files:** Create `lib/guard.js`, `test/guard.test.js`. Modify `lib/files.js`, `app/api/raw/route.js`, `app/api/asset/route.js`, `app/api/auth/login/route.js`, `app/api/auth/logout/route.js`, `next.config.mjs`.

**Interfaces:**
- Produces: `sandboxHeaders(extension: string) -> object` in `lib/files.js`.
- Produces: `sameOrigin(origin: string|null, host: string|null) -> boolean` in `lib/guard.js`: true only when `origin` parses and its `host` equals `host`.
- Produces: `terminalAccess({ signedIn: boolean, password: string, uri: string, method: string, origin: string|null, host: string|null }) -> { status: 200|401|403, error?: string }` in `lib/guard.js`.

- [ ] **Step 1: Write the failing test** (`test/guard.test.js`)

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sameOrigin, terminalAccess } from '../lib/guard.js';
import { sandboxHeaders } from '../lib/files.js';

const ok = { signedIn: true, password: 'x'.repeat(16), uri: '/api/sessions', method: 'GET', origin: null, host: 'homebot.local:18443' };
const status = (over) => terminalAccess({ ...ok, ...over }).status;

test('SVG and HTML are sandboxed, other files are not', () => {
  for (const e of ['.svg', '.html', '.htm']) assert.match(sandboxHeaders(e)['content-security-policy'], /^sandbox; default-src 'none'/);
  assert.deepEqual(sandboxHeaders('.pdf'), {});
});
test('origin must match host exactly, port included', () => {
  assert.equal(sameOrigin('https://homebot.local:18443', 'homebot.local:18443'), true);
  assert.equal(sameOrigin('https://homebot.local:8443', 'homebot.local:18443'), false);
  assert.equal(sameOrigin('null', 'homebot.local:18443'), false);
  assert.equal(sameOrigin(null, 'homebot.local:18443'), false);
});
test('terminal access', () => {
  assert.equal(status({}), 200);
  assert.equal(status({ signedIn: false }), 401);
  assert.equal(status({ password: 'x'.repeat(15) }), 403);
  assert.equal(status({ uri: '/ws?s=a' }), 403);                      // websocket needs an Origin
  assert.equal(status({ uri: '/ws?s=a', origin: 'https://homebot.local:18443' }), 200);
  assert.equal(status({ method: 'POST' }), 403);                      // writes need an Origin
  assert.equal(status({ method: 'DELETE', origin: 'https://evil.test' }), 403);
  assert.equal(status({ origin: 'https://evil.test' }), 403);         // a wrong Origin is refused even on reads
});
```

- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement. `sandboxHeaders` value: `sandbox; default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'` as `content-security-policy`. The 403 for a short passphrase has `error: 'Set a passphrase of at least 16 characters to use the terminal.'`.
- [ ] **Step 4:** Spread `sandboxHeaders(extension)` into both file routes (replacing the HTML-only line in `raw`). Login and logout return 403 unless `sameOrigin(origin, x-forwarded-host ?? host)`. Add `Content-Security-Policy: frame-ancestors 'self'` for all pages in `next.config.mjs` `headers()`, without overwriting the sandbox policy on `/api/*` (use `source: '/'`).
- [ ] **Step 5:** `npm install && npm test && npm run build`. Expected: all pass, build succeeds.
- [ ] **Step 6:** Commit `Sandbox script-capable files and check Origin`.

### Task 3: tmuxlab accepts the key in a header on WebSockets

**Files:** Modify `/home/w1/tmuxlab/server.js` (the `server.on('upgrade', …)` handler), `/home/w1/tmuxlab/test/api.test.js`. Work on a tmuxlab branch `webos`.

**Interfaces:**
- Produces: `/ws` authorises with `Authorization: Bearer <key>` when present, else `?token=`.

- [ ] **Step 1:** Add a test next to the existing WebSocket test: with a session created, connect `new WebSocket(base.replace('http', 'ws') + '/ws?s=<name>', { headers: { authorization: 'Bearer ' + TOKEN } })` and assert it opens; with `Bearer nope` and no `?token`, assert it fails with 401.
- [ ] **Step 2:** `npm test`. Expected: the new test fails.
- [ ] **Step 3:** `const who = auth.check((req.headers.authorization || '').replace(/^Bearer /, '') || url.searchParams.get('token'));`
- [ ] **Step 4:** `npm test`. Expected: all pass (36 or more).
- [ ] **Step 5:** Commit `Accept the device key in a header on WebSocket upgrades`.

### Task 4: Proxy, auth endpoint and client helpers

**Files:** Create `app/api/tmux-auth/route.js`, `lib/terminal/api.js`, `test/terminal-api.test.js`. Modify `Caddyfile`, `docker-compose.yml`, `.env.example`.

**Interfaces:**
- Consumes: `terminalAccess` (Task 2), header auth (Task 3).
- Produces: `GET /api/tmux-auth` answers `terminalAccess` using `requestIsAuthorized`, `x-forwarded-uri`, `x-forwarded-method`, `origin`, `x-forwarded-host`.
- Produces in `lib/terminal/api.js`:
  - `class TmuxError extends Error { status: number }`
  - `tmux(path: string, opts?: { method?: string, body?: any, onUnauthorized?: () => void }) -> Promise<any>`: fetches `/tmux` + path, 15 s timeout. 401 calls `onUnauthorized` (default `location.reload()`) and throws. Network failure or 502/503/504 throws `TmuxError('Can’t reach the terminal server.', 502)`. Other errors use the body's `error`.
  - `wsUrl(loc: { protocol, host }, params: object) -> string` giving `wss://host/tmux/ws?...`
  - `hostPath(root: string, rel: string) -> string`
  - `W(session: string, window: number) -> string` giving `/api/windows/<encoded>/<n>`

- [ ] **Step 1: Write the failing test**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmux, wsUrl, hostPath, W } from '../lib/terminal/api.js';

test('paths and urls', () => {
  assert.equal(hostPath('/home/w1', ''), '/home/w1');
  assert.equal(hostPath('/home/w1', "a b/it's/ü"), "/home/w1/a b/it's/ü");
  assert.equal(wsUrl({ protocol: 'https:', host: 'h:1' }, { s: 'a b' }), 'wss://h:1/tmux/ws?s=a+b');
  assert.equal(W('a b', 2), '/api/windows/a%20b/2');
});
test('401 asks for sign-in, outages say so', async () => {
  let asked = 0;
  globalThis.fetch = async () => new Response('{}', { status: 401 });
  await assert.rejects(tmux('/api/sessions', { onUnauthorized: () => asked++ }), { status: 401 });
  assert.equal(asked, 1);
  globalThis.fetch = async () => new Response('', { status: 502 });
  await assert.rejects(tmux('/api/sessions'), { status: 502, message: /reach the terminal server/ });
  globalThis.fetch = async () => { throw new TypeError('network'); };
  await assert.rejects(tmux('/api/sessions'), { status: 502 });
});
```

- [ ] **Step 2:** `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement both files.
- [ ] **Step 4:** Write the Caddyfile. Caddy moves to host networking so that connections by LAN or Tailscale address get a matching certificate.

```
{
	auto_https disable_redirects
	admin off
}

{$HOMEBOT_SITES:https://homebot.local:18443} {
	tls internal
	handle_path /tmux/* {
		@engine path /api/* /ws
		handle @engine {
			route {
				forward_auth 127.0.0.1:{$READER_PORT:13000} {
					uri /api/tmux-auth
				}
				request_header Authorization "Bearer {$TMUXLAB_KEY}"
				reverse_proxy {$TMUXLAB_UPSTREAM:127.0.0.1:7681}
			}
		}
		respond 404
	}
	handle {
		reverse_proxy 127.0.0.1:{$READER_PORT:13000}
	}
}
```

- [ ] **Step 5:** In `docker-compose.yml`: reader gets `ports: ["127.0.0.1:${READER_PORT:-13000}:3000"]`, `HOST_DOCS_ROOT: ${DOCS_DIR:-/home/w1}`, volume `${DOCS_DIR:-/home/w1}:/docs:ro`, `container_name: ${READER_NAME:-homebot-reader}`. caddy gets `network_mode: host` (no `ports`), `container_name: ${CADDY_NAME:-ignis-caddy}`, environment `HOMEBOT_SITES`, `READER_PORT`, `TMUXLAB_UPSTREAM`, `TMUXLAB_KEY: ${TMUXLAB_KEY:?Add TMUXLAB_KEY to .env}`. Document each in `.env.example`; `HOMEBOT_SITES` is a comma-separated list such as `https://homebot.local:18443, https://192.0.2.10:18443`.
- [ ] **Step 6:** Verify: `TMUXLAB_KEY=x DOCS_PASSWORD=x AUTH_SECRET=x docker compose config -q` exits 0, and `docker run --rm -e TMUXLAB_KEY=x -v "$PWD/Caddyfile:/etc/caddy/Caddyfile:ro" caddy:2 caddy validate --config /etc/caddy/Caddyfile` prints `Valid configuration`.
- [ ] **Step 7:** Commit `Proxy the terminal server behind Homebot sign-in`.

### Task 5: Terminal engine and a staging stack

**Files:** Create `lib/terminal/engine.js`, `lib/terminal/gestures.js`, `app/ui/terminal-pane.js`, `app/terminal.css`, `test/stage.sh`, `test/e2e.mjs`. Modify `package.json` (xterm dependencies, `playwright-core` dev dependency), `app/layout.js` (import the CSS and `@xterm/xterm/css/xterm.css`), `app/page.js`.

**Interfaces:**
- Consumes: `tmux`, `wsUrl`, `W`, `TmuxError`.
- Produces: `createTerminal(el: HTMLElement, opts) -> { term, send(data), paste(text), focus(), fit(), reconnect(), dispose() }` with `opts = { session: string, window?: number, fontSize: number, getWindow(): object|null, onState(state: 'ok'|'wait'|''), onView(name: string), onScrollback(shown: boolean), onGone(): void, toast(message: string, bad?: boolean): void }`.
- Produces: `<TerminalPane session={string} window={number?} data={sessionObject|null} onGone={fn} toast={fn} />`.
- `app/page.js` passes `hostRoot={process.env.HOST_DOCS_ROOT || '/home/w1'}` to the signed-in app.

The behaviour to move, from `/home/w1/tmuxlab/public/js/term.js` (read it; keep its comments that explain why):

| Behaviour | Source |
|---|---|
| copy helper | `copyText` (~line 49) |
| xterm options, addons, OSC 52, wheel, click-vs-drag, right-click paste, Ctrl+V | `Pane` constructor (~64–135) |
| scroll-back before typing, connect, view frame, reconnect with backoff, close codes 4404 / >=4000 | `input`, `ctl`, `connect` (~152–191) |
| queued server scrolling | `queueScroll` (~882) |
| touch: swipe with momentum, pinch, long-press arrows and menu, double-tap Tab, three-finger paste | `touchScroll` (~895) |
| Android keyboard diffing | `softKeyboard` (~986) |

Differences: no `token` query parameter (use `wsUrl(location, …)`); no address failover; `applyMods` and the key bar wait for Plan 2; `onGone` fires when the close code says the session ended and a fresh `/api/sessions` no longer lists it; a 401 from that fetch sends the user to sign-in; the long-press menu is a small local list with Copy, Select line, Paste. Theme `homebot`: background `#202531`, foreground `#dce3f0`, cursor `#73d9bd`, selection `#948aff55`; ANSI colours from the `tokyo` entry.

- [ ] **Step 1:** Write `test/stage.sh {up|down}`. `up` starts a tmuxlab from `/home/w1/tmuxlab` with `TMUXLAB_SOCKET=tlstage TMUXLAB_HOME=$(mktemp -d) TMUXLAB_TOKEN=stage-token-1234 PORT=7682 HOST=127.0.0.1`, then `docker compose -p homebot-webos up -d --build` with `READER_NAME=homebot-stage-reader CADDY_NAME=homebot-stage-caddy READER_PORT=13001 HOMEBOT_SITES=https://localhost:18444 TMUXLAB_UPSTREAM=127.0.0.1:7682 TMUXLAB_KEY=stage-token-1234 DOCS_PASSWORD=stage-passphrase-0123 AUTH_SECRET=stage-secret-0123456789 DOCS_DIR=<temp dir containing "a b/it's ü/note.md">`. `down` removes the stack with `-v`, kills the server by its saved PID and runs `tmux -L tlstage kill-server`.
- [ ] **Step 2:** Write the first part of `test/e2e.mjs` (playwright-core, `ignoreHTTPSErrors: true`, base `https://localhost:18444`, executable from `CHROME_PATH`):
  - signed out: `GET /tmux/api/sessions` is 401, and a WebSocket to `/tmux/ws?s=x` does not open;
  - signed in: `POST /tmux/api/sessions {name:'e2e'}` from the page is 200;
  - open `/?term=e2e`, wait for `.xterm`, type `echo hi-$((40+2))` and Enter, assert the terminal text contains `hi-42`;
  - drag across `hi-42` and assert the clipboard holds it (grant `clipboard-read`, `clipboard-write`);
  - set the clipboard to `echo pasted` and right-click in the terminal; assert `echo pasted` appears;
  - run `seq 500`, scroll the wheel up, assert earlier numbers show and the "History" hint appears; type a character and assert the hint hides.
- [ ] **Step 3:** `test/stage.sh up && node test/e2e.mjs`. Expected: FAIL at the `.xterm` wait.
- [ ] **Step 4:** Implement engine, gestures, `TerminalPane` (header with session name and connection state, reconnect banner, history hint with Exit) and render it when the URL has `?term=`.
- [ ] **Step 5:** Rebuild the stage and run `node test/e2e.mjs`. Expected: all checks pass.
- [ ] **Step 6:** Commit `Terminal in Homebot`.

### Task 6: Split the shell, add the sessions list

**Files:** Create `app/ui/shell.js`, `app/ui/files.js`, `app/ui/sessions.js`. Delete `app/reader.js`. Modify `app/page.js`, `app/terminal.css`, `app/login.js` (replace `READ-ONLY ACCESS` with `PRIVATE ACCESS`).

**Interfaces:**
- Consumes: `tmux`, `TerminalPane`.
- Produces: `useSessions() -> { sessions: Array, error: string, refresh(): Promise<void> }`: polls `/api/sessions` every 3 s, pauses while `document.hidden`, keeps the last list on error.
- Produces: `<Files path file hidden onNavigate theme />` and `<SessionList sessions error active onOpen onNew onRename onClose />`.
- Session object: `{ name, activity, windows: [{ index, active, cmd, cwd, running, inMode, prompt, repo, branch }], views: { [viewName]: windowIndex } }`.

- [ ] **Step 1:** Add to `test/e2e.mjs`: the sidebar shows `All files` and `Terminal` entries and a `Sessions` section listing `e2e`; clicking it opens the terminal and sets `?term=e2e`; browser Back returns to files; New session creates one and opens it; Rename changes its row; Close asks for confirmation and removes it. With the stage tmuxlab stopped, the file grid still loads and the Sessions section reads `Can’t reach the terminal server.`; after restarting it, the list returns within 10 s.
- [ ] **Step 2:** Run it. Expected: FAIL at the sidebar check.
- [ ] **Step 3:** Move the Files screen out of `reader.js` unchanged in behaviour and look; keep search, theme, recent files and logout in `shell.js`. Footer text `READ-ONLY BY DESIGN` becomes `FILES ARE READ-ONLY`.
- [ ] **Step 4:** Add the sessions UI. Row: name, running program or folder, mint dot when any window runs, amber dot when `prompt`. New session dialog: name (optional, `^[\w.-]{0,64}$`), folder (default `hostRoot`), command (select from `GET /api/presets`); posts `{ name, cwd, cmd }`. Close dialog states the session's programs will stop. Search results also include matching session names.
- [ ] **Step 5:** Run unit tests and e2e. Expected: all pass, including the Task 5 checks.
- [ ] **Step 6:** Commit `Sessions beside files in the Homebot shell`.

### Task 7: Open terminal here, side by side, phone layout

**Files:** Modify `app/ui/shell.js`, `app/ui/files.js`, `app/ui/sessions.js`, `app/terminal.css`, `test/e2e.mjs`.

**Interfaces:**
- Consumes: `hostPath`, `hostRoot`.
- URL: `?term=<session>` combines with `?path=` or `?file=`.

- [ ] **Step 1:** Add checks:
  - in folder `a b/it's ü`, `Open terminal here` creates a session; typing `pwd` shows that folder;
  - at 1400px wide, `?file=…&term=e2e` shows the document and the terminal side by side; dragging the divider changes their widths, and the width survives reload;
  - at 390×844, only the terminal shows with a `Files` back button, and there is no horizontal page scroll;
  - with the terminal focused, pressing `/` types `/` and Ctrl+K reaches the shell (no search popover);
  - `tmux -L tlstage kill-session -t e2e` while viewing: a message `Session e2e ended` shows, the pane closes, and no further WebSocket connects in the next 5 s;
  - after `POST /api/auth/logout`, the page shows the sign-in screen within 10 s.
- [ ] **Step 2:** Run. Expected: FAIL at `Open terminal here`.
- [ ] **Step 3:** Implement. The button is in the page top line of a folder, and on a file view it uses the file's folder. Split from 1000px; divider has `role="separator"`, arrow keys move it, width stored in `localStorage` key `homebot-split` (25% to 75%). Global key handler returns early when the event target is inside `.xterm`; Ctrl+Shift+K opens search from a terminal.
- [ ] **Step 4:** Run unit tests, e2e and `npm run build`. Expected: all pass.
- [ ] **Step 5:** Take screenshots (light and dark; 1400px split, terminal only, 390px) and look at them. Fix what looks unlike Homebot.
- [ ] **Step 6:** Update `README.md`: features, new `.env` values, security notes (one passphrase opens a shell), host networking, rollback. Commit `Open terminal here, split view, phone layout`.
- [ ] **Step 7:** `test/stage.sh down`. Send the user the screenshots.

### Task 8: Switch over (only after the user says yes)

**Files:** `/home/wirin/homebot-library/.env` (add values), merge `webos` into `main` in both repos.

- [ ] **Step 1:** Show the user the changes and the stage screenshots. Stop unless they approve.
- [ ] **Step 2:** Record rollback points: `git -C <repo> rev-parse HEAD` for both; `docker tag ignis-docker-reader ignis-docker-reader:before-webos`.
- [ ] **Step 3:** Merge tmuxlab `webos`, run `npm test`, `systemctl --user restart tmuxlab` (tmux sessions survive).
- [ ] **Step 4:** Create the device key without printing it: POST `{"name":"Homebot"}` to `http://127.0.0.1:7681/api/devices` with the token in `~/.config/tmuxlab/token`, append `TMUXLAB_KEY=…` to `.env`; add `HOMEBOT_SITES` with `homebot.local` and the server's LAN and Tailscale addresses. Check `.env` stays mode 600 and `DOCS_PASSWORD` is at least 16 characters (print the length only). **Replace `AUTH_SECRET`** with a new random value: cookies issued while Homebot could only read files must not open a shell. Every device signs in again. Every `HOMEBOT_SITES` entry must end in `:18443` (without a port Caddy would take :443 on the host). Keep a copy of the old `.env`.
- [ ] **Step 5:** `git merge webos` in `/home/wirin/homebot-library`, then `docker compose up -d --build`.
- [ ] **Step 6:** Verify: `curl -sk https://homebot.local:18443/api/health` is ok; `/tmux/api/sessions` without a cookie is 401; ports 13000 listens on 127.0.0.1 only; the user signs in, opens a terminal, and confirms the certificate is still trusted.
- [ ] **Step 7:** Rollback if any check fails: reset the merge, restore the old `.env`, `docker tag ignis-docker-reader:before-webos ignis-docker-reader`, then `docker compose up -d --no-build` (no download needed).

## Later plans

Spec phase 3 (agents, questions, notifications, launcher, tabs, windows, panes, key bar), phase 4 (remaining features), phase 5 (Android), phase 6 (retire the old page).
