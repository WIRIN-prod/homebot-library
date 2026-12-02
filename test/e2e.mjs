// Browser checks against the staging stack (test/stage.sh up).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';

const BASE = 'https://localhost:18444';
const DOCS = `${process.env.STAGE_DIR || '/tmp/homebot-stage'}/docs`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1400, height: 860 } });
await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

const stage = (cmd) => execFileSync('test/stage.sh', [cmd]);
const side = () => page.locator('aside.sidebar');
const row = (name) => side().locator('.session-row', { hasText: name });
const check = async (name, fn) => { await fn(); console.log('ok -', name); };
const api = (path, method = 'GET', body) => page.evaluate(async ([path, method, body]) => {
  const r = await fetch(path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body) });
  return r.status;
}, [path, method, body]);
const opens = () => page.evaluate(() => new Promise((done) => {
  const ws = new WebSocket(`wss://${location.host}/tmux/ws?s=x`);
  ws.onopen = () => { ws.close(); done(true); }; ws.onerror = () => done(false);
}));
const screen = () => page.locator('.xterm-rows').innerText().then((t) => t.replace(/ /g, ' '));
const shows = (re) => page.waitForFunction(([src]) => new RegExp(src).test(document.querySelector('.xterm-rows')?.innerText.replace(/ /g, ' ') || ''), [re.source], { timeout: 8000 });
const run = async (cmd) => { await page.keyboard.type(cmd); await page.keyboard.press('Enter'); };

try {
  await page.goto(BASE);
  await check('signed out: no terminal API, no WebSocket', async () => {
    assert.equal(await api('/tmux/api/sessions'), 401);
    assert.equal(await opens(), false);
  });
  await check('sign in', async () => {
    assert.equal(await api('/api/auth/login', 'POST', { password: 'stage-passphrase-0123' }), 200);
    await api('/tmux/api/sessions/e2e', 'DELETE'); // left over from an earlier run
    assert.equal(await api('/tmux/api/sessions', 'POST', { name: 'e2e', cwd: DOCS }), 200);
  });
  await check('type in the terminal', async () => {
    await page.goto(`${BASE}/?term=e2e`);
    await page.locator('.xterm').waitFor({ timeout: 8000 });
    await page.locator('.xterm').click();
    await page.waitForTimeout(800);
    await run('clear; echo hi-$((40+2))');
    await shows(/hi-42/);
  });
  await check('drag selects and copies', async () => {
    const row = page.locator('.xterm-rows > div', { hasText: /^hi-42/ }).first();
    const box = await row.boundingBox();
    const cell = await page.evaluate(() => { const s = document.querySelector('.xterm-screen'); return s.clientWidth; });
    assert.ok(cell > 0);
    await page.mouse.move(box.x + 1, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 140, box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /hi-42/);
  });
  await check('right click pastes when the program takes the mouse', async () => {
    await run("printf '\\033[?1000h'");
    await page.waitForTimeout(500);
    await page.evaluate(() => navigator.clipboard.writeText('echo pasted'));
    await page.locator('.xterm-screen').click({ button: 'right', position: { x: 200, y: 200 } });
    await shows(/echo pasted/);
    await page.keyboard.press('Control+c');
    await run("printf '\\033[?1000l'; clear");
  });
  await check('wheel scrolls history, typing returns', async () => {
    await run('seq 500');
    await shows(/\b500\b/);
    await page.locator('.xterm-screen').hover();
    for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, -200); await page.waitForTimeout(40); }
    await page.locator('.term-history').waitFor({ timeout: 5000 });
    assert.doesNotMatch(await screen(), /\b500\b/);
    await page.keyboard.type('x');
    await page.locator('.term-history').waitFor({ state: 'hidden', timeout: 5000 });
    await page.keyboard.press('Control+u');
  });
  await check('sidebar lists sessions beside files', async () => {
    await page.goto(BASE);
    await side().getByRole('button', { name: /All files/ }).waitFor();
    await side().getByRole('button', { name: 'Terminal', exact: true }).waitFor();
    await row('e2e').locator('.session-open').click();
    await page.locator('.xterm').waitFor();
    assert.equal(new URL(page.url()).searchParams.get('term'), 'e2e');
    await page.goBack();
    await page.locator('.file-grid').waitFor();
  });
  await check('new, rename and close a session', async () => {
    await api('/tmux/api/sessions/made', 'DELETE'); await api('/tmux/api/sessions/renamed', 'DELETE');
    await side().getByRole('button', { name: 'New session' }).click();
    const dialog = page.locator('dialog[open]');
    await dialog.getByLabel('Name').fill('made');
    await dialog.getByRole('button', { name: 'Start session' }).click();
    await page.waitForURL(/term=made/);
    await page.locator('.xterm').waitFor();
    await row('made').getByRole('button', { name: 'Rename made' }).click();
    await dialog.getByLabel('Name').fill('renamed');
    await dialog.getByRole('button', { name: 'Rename' }).click();
    await row('renamed').waitFor();
    await page.waitForURL(/term=renamed/);
    await row('renamed').getByRole('button', { name: 'Close renamed' }).click();
    assert.match(await dialog.innerText(), /will stop/);
    await dialog.getByRole('button', { name: 'Close session' }).click();
    await row('renamed').waitFor({ state: 'detached' });
    assert.equal(new URL(page.url()).searchParams.get('term'), null);
  });
  await check('files keep working while the terminal server is down', async () => {
    stage('engine-stop');
    await page.goto(BASE);
    await page.locator('.file-grid').waitFor();
    await side().getByText('Can’t reach the terminal server.').waitFor({ timeout: 8000 });
    stage('engine-start');
    await row('e2e').waitFor({ timeout: 10000 });
  });
  assert.deepEqual(errors, [], 'page errors');
  console.log('all e2e checks passed');
} catch (e) {
  await page.screenshot({ path: `${process.env.STAGE_DIR || '/tmp/homebot-stage'}/fail.png` }).catch(() => {});
  console.error(e.message, errors);
  process.exitCode = 1;
} finally {
  await browser.close();
}
