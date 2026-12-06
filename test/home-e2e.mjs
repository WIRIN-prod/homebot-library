// Home, the new chat screen, the git details above the message box, and /plugin and /mcp.
// Needs test/stage.sh up. STAGE_DIR must be the stage's folder.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const BASE = 'https://localhost:18444';
const STAGE = process.env.STAGE_DIR || '/tmp/homebot-stage';
const SHOTS = process.env.SHOTS || STAGE;
const REPO = `${STAGE}/docs/repo`;

const git = (...args) => execFileSync('git', ['-C', REPO, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { stdio: 'pipe' }).toString().trim();
fs.rmSync(REPO, { recursive: true, force: true });
fs.mkdirSync(REPO, { recursive: true });
git('init', '-q', '-b', 'main');
fs.writeFileSync(`${REPO}/a.txt`, 'one\n'); git('add', '.'); git('commit', '-qm', 'First commit');
git('branch', 'other');
fs.writeFileSync(`${REPO}/a.txt`, 'two\n');

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const errors = [];
async function open(viewport, extra = {}) {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport, ...extra });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE);
  assert.equal(await post(page, '/api/auth/login', { password: 'stage-passphrase-0123' }), 200);
  await page.reload();
  return page;
}
const post = (page, path, body) => page.evaluate(([p, b]) => fetch(p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.status), [path, body]);
const check = async (name, fn) => { await fn(); console.log('ok -', name); };
const box = (page) => page.getByRole('textbox', { name: 'Message' });
const send = async (page, text) => { await box(page).fill(text); await page.keyboard.press('Escape'); await page.getByLabel('Send', { exact: true }).click(); };

let page, made;
try {
  page = await open({ width: 1400, height: 860 });
  assert.equal(await post(page, '/agents/api/projects', { projects: [{ id: 'repo', label: 'Repo', cwd: REPO }] }), 200);

  await check('the app opens on Home, with projects and their branch', async () => {
    await page.goto(BASE);
    const home = page.locator('.home');
    await home.locator('.home-project', { hasText: 'Repo' }).getByText('1 uncommitted').waitFor();
    for (const name of ['Now', 'Projects', 'Recent chats', 'Usage left']) await home.getByRole('region', { name }).waitFor();
    await page.screenshot({ path: `${SHOTS}/home.png` });
  });
  await check('a project on Home starts a new chat there, with its git details', async () => {
    await page.locator('.home-project', { hasText: 'Repo' }).getByTitle(`New chat in ${REPO}`).click();
    await page.locator('.new-chat').waitFor();
    assert.equal(new URL(page.url()).searchParams.get('new'), 'repo');
    const bar = page.locator('.git-bar');
    await bar.getByRole('button', { name: /Branch main/ }).waitFor();
    await bar.getByText('Last: First commit').waitFor();
    await page.screenshot({ path: `${SHOTS}/new-chat.png` });
  });
  await check('uncommitted work can be read, and commits listed', async () => {
    await page.getByRole('button', { name: '1 uncommitted' }).click();
    await page.locator('.changes').getByText('+two').waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Recent commits' }).click();
    await page.locator('.git-commit', { hasText: 'First commit' }).waitFor();
    await page.keyboard.press('Escape');
  });
  await check('the branch can be changed from the bar', async () => {
    await page.getByRole('button', { name: /Branch main/ }).click();
    await page.getByRole('menuitemradio', { name: 'other' }).click();
    await page.getByRole('button', { name: /Branch other/ }).waitFor();
    assert.equal(git('branch', '--show-current'), 'other');
    assert.equal(fs.readFileSync(`${REPO}/a.txt`, 'utf8'), 'two\n', 'uncommitted work is kept');
  });
  await check('/plugin and /mcp alone open their screens', async () => {
    await send(page, '/plugin');
    await page.getByRole('tab', { name: 'Plugins', selected: true }).waitFor();
    await page.keyboard.press('Escape');
    await send(page, '/mcp');
    await page.getByRole('tab', { name: 'MCP servers', selected: true }).waitFor();
    await page.keyboard.press('Escape');
    assert.equal(new URL(page.url()).searchParams.get('s'), null, 'no chat was started for them');
  });
  await check('/mcp add and remove work from the box', async () => {
    await send(page, '/mcp add -s user demo -- echo hello');
    await page.locator('.chat-notice', { hasText: 'Added demo' }).waitFor();
    await send(page, '/mcp remove demo');
    await page.locator('.chat-notice', { hasText: 'Removed demo' }).waitFor();
    await send(page, '/mcp remove demo');
    await page.locator('.form-error', { hasText: 'No server called demo' }).waitFor();
    assert.equal(await box(page).inputValue(), '/mcp remove demo', 'what failed is back in the box');
    await box(page).fill('');
  });
  await check('the first message makes the chat', async () => {
    await send(page, 'hello from home');
    await page.waitForURL(/[?&]s=s_/);
    made = new URL(page.url()).searchParams.get('s');
    await page.locator('.chat-pane .msg-user', { hasText: 'hello from home' }).waitFor();
    await page.locator('.chat-pane .git-bar').getByRole('button', { name: /Branch other/ }).waitFor();
    await page.screenshot({ path: `${SHOTS}/chat-git.png` });
  });
  await check('commands also work inside a chat', async () => {
    await page.locator('.chat-pane').getByRole('textbox', { name: 'Message' }).fill('/mcp');
    await page.keyboard.press('Escape');
    await page.locator('.chat-pane').getByLabel('Send', { exact: true }).click();
    await page.getByRole('tab', { name: 'MCP servers', selected: true }).waitFor();
    await page.keyboard.press('Escape');
  });
  await check('Home and Chats on the rail', async () => {
    const side = page.locator('[data-sidebar="sidebar"]');
    await side.getByRole('button', { name: 'Home', exact: true }).click();
    await page.locator('.home').waitFor();
    assert.equal(new URL(page.url()).search, '');
    await side.getByRole('button', { name: 'Chats', exact: true }).click();
    await page.locator('.new-chat').waitFor();
    await page.goBack();
    await page.locator('.home').waitFor();
  });
  await check('Home shows where a project stands, and Status asks for it', async () => {
    await page.goto(BASE);
    const row = page.locator('.home-project', { hasText: 'Repo' });
    await row.locator('.last-said', { hasText: 'You said: hello from home' }).waitFor();
    await page.screenshot({ path: `${SHOTS}/home.png` });
    await row.getByRole('button', { name: 'Ask Repo for its status' }).click();
    await page.locator('.chat-pane .msg-user', { hasText: 'status' }).waitFor();
    await page.locator('.chat-pane .msg-agent', { hasText: 'You said: status' }).waitFor();
  });
  await check('quick replies send in one tap, and can be changed', async () => {
    const replies = page.getByRole('group', { name: 'Quick replies' });
    await replies.getByRole('button', { name: 'continue' }).click();
    await page.locator('.chat-pane .msg-agent', { hasText: 'You said: continue' }).waitFor();
    await replies.getByRole('button', { name: 'Edit quick replies' }).click();
    await page.getByRole('textbox', { name: 'Quick replies, one to a line' }).fill('ship it');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.reload();
    await replies.getByRole('button', { name: 'ship it' }).waitFor();
    await page.locator('.chat-pane .git-bar').waitFor();
    assert.equal(await replies.getByRole('button', { name: 'retry' }).count(), 0);
    await page.screenshot({ path: `${SHOTS}/chat-git.png` });
  });
  await check('test runs and cron chats are kept out of History until asked for', async () => {
    for (const text of ['[cron:1 nightly] review', 'throwaway test']) {
      const id = await page.evaluate(async (text) => {
        const call = (path, body) => fetch(`/agents/api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
        const { session } = await call('sessions', { provider: 'claude', cwd: '/tmp' });
        await call(`sessions/${session.id}/send`, { text });
        await new Promise((r) => setTimeout(r, 800));
        return session.id;
      }, text);
      assert.equal(await post(page, `/agents/api/sessions/${id}/close`, {}), 200);
    }
    await page.goto(BASE);
    const side = page.locator('[data-sidebar="sidebar"]');
    await side.getByRole('button', { name: 'History', exact: true }).click();
    await side.getByText('Show 2 test and cron chats').waitFor();
    assert.equal(await side.locator('.past-row', { hasText: 'throwaway test' }).count(), 0);
    assert.equal(await page.locator('.home-recent', { hasText: 'throwaway test' }).count(), 0);
    await side.getByRole('switch').click();
    await side.locator('.past-row', { hasText: 'throwaway test' }).waitFor();
  });
  await check('a closed chat can be read from History with its title', async () => {
    assert.equal(await post(page, `/agents/api/sessions/${made}/close`, {}), 200);
    await page.reload();
    const side = page.locator('[data-sidebar="sidebar"]');
    await side.getByRole('button', { name: 'History', exact: true }).click();
    const past = side.locator('.past-row').first();
    const title = await past.locator('.truncate').first().innerText();
    await past.click();
    await page.locator('.chat-pane h1', { hasText: title }).waitFor();
  });

  await check('phone: Home first, the menu opens the lists, nothing spills sideways', async () => {
    const phone = await open({ width: 390, height: 780 }, { hasTouch: true, isMobile: true });
    await phone.locator('.home .home-project').first().waitFor();
    const wide = () => phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    assert.ok(await wide());
    await phone.screenshot({ path: `${SHOTS}/home-phone.png` });
    await phone.locator('.home').getByRole('button', { name: 'New chat' }).click();
    await phone.locator('.new-chat .git-bar').waitFor();
    assert.ok(await wide());
    await phone.screenshot({ path: `${SHOTS}/new-chat-phone.png` });
    await phone.getByRole('button', { name: /^Toggle navigation/ }).click();
    await phone.locator('[data-sidebar="sidebar"]').getByRole('button', { name: 'Home', exact: true }).click();
    await phone.locator('.home').waitFor();
    await phone.locator('[data-sidebar="sidebar"]').waitFor({ state: 'hidden' });
  });
  assert.deepEqual(errors, [], 'page errors');
  console.log('all home checks passed');
} catch (e) {
  await page?.screenshot({ path: `${STAGE}/fail.png` }).catch(() => {});
  console.error(e.message, errors);
  process.exitCode = 1;
} finally {
  await browser.close();
}
