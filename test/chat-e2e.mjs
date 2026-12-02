// Browser checks of the chats against the staging stack (test/stage.sh up), with stand-in agents.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const BASE = 'https://localhost:18444';
const STAGE = process.env.STAGE_DIR || '/tmp/homebot-stage';
const FOLDER = `${STAGE}/docs/a b/it's ü`;
const SHOTS = process.env.SHOTS || STAGE;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const errors = [], outside = [];
const check = async (name, fn) => { await fn(); console.log('ok -', name); };

async function open(options) {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, ...options });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => { if (!r.url().startsWith(BASE) && !r.url().startsWith('data:')) outside.push(r.url()); });
  await page.goto(BASE);
  return page;
}
const api = (page, path, body) => page.evaluate(async ([path, body]) => {
  const r = await fetch(path, { method: body ? 'POST' : 'GET', headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body) });
  return r.status;
}, [path, body]);
const login = async (page) => { assert.equal(await api(page, '/api/auth/login', { password: 'stage-passphrase-0123' }), 200); await page.reload(); };
const pane = (page) => page.locator('.chat-pane');
const side = (page) => page.locator('[data-sidebar="sidebar"]');
const dialog = (page) => page.locator('[data-slot=dialog-content], [data-slot=alert-dialog-content]');
const pick = (page, name) => page.getByRole('menuitem', { name }).click();
const act = async (page, name, what) => { await side(page).getByRole('button', { name: `Actions for ${name}` }).click(); await pick(page, what); };
const project = (page, name) => side(page).locator('.project', { has: page.locator('.project-name', { hasText: new RegExp(`^${name}`) }) });
const said = (page, text) => pane(page).locator('.msg-agent', { hasText: text }).last().waitFor({ timeout: 8000 });
const send = async (page, text) => { await pane(page).getByRole('textbox', { name: 'Message' }).fill(text); await pane(page).getByLabel('Send').click(); };

try {
  const page = await open({ viewport: { width: 1400, height: 860 } });
  await check('signed out: nothing from the agent service', async () => {
    assert.equal(await api(page, '/agents/api/workspace'), 401);
    assert.equal(await api(page, '/agents/api/sessions', { provider: 'claude', cwd: '/tmp' }), 401);
  });
  await login(page);
  await check('a page from elsewhere cannot start a session', async () => {
    const r = await page.request.post(`${BASE}/agents/api/sessions`, { headers: { origin: 'https://evil.example' }, data: { provider: 'claude', cwd: '/tmp' } });
    assert.equal(r.status(), 403);
  });
  await check('make the folder you are browsing a project', async () => {
    await page.goto(`${BASE}/?path=${encodeURIComponent("a b/it's ü")}`);
    await page.getByRole('button', { name: 'Make this folder a project' }).click();
    assert.equal(await dialog(page).getByLabel('Folder', { exact: true }).inputValue(), FOLDER);
    assert.equal(await dialog(page).getByLabel('Name').inputValue(), "it's ü");
    await dialog(page).getByLabel('Name').fill('Notes');
    await dialog(page).getByRole('button', { name: 'Create project' }).click();
    await project(page, 'Notes').waitFor({ timeout: 8000 });
    await page.getByRole('button', { name: 'Make this folder a project' }).waitFor({ state: 'detached' });
  });
  await check('make a project by browsing to a folder', async () => {
    await side(page).getByRole('button', { name: 'New project' }).first().click();
    const browser_ = dialog(page).getByRole('group', { name: 'Folders' });
    await browser_.getByRole('button', { name: 'Up' }).click();
    await browser_.getByRole('button', { name: 'Up' }).click();
    await browser_.getByRole('button', { name: 'a b', exact: true }).click();
    assert.equal(await dialog(page).getByLabel('Folder', { exact: true }).inputValue(), `${STAGE}/docs/a b`);
    await dialog(page).getByRole('button', { name: 'Create project' }).click();
    await project(page, 'a b').waitFor({ timeout: 8000 });
    await page.waitForURL(/path=a\+b/);
  });
  await check('a project opens as its files; open Claude there and approve with a button', async () => {
    await page.goto(BASE);
    await project(page, 'Notes').locator('.project-name').click();
    await page.locator('.file-card', { hasText: 'note.md' }).waitFor({ timeout: 8000 });
    await page.getByRole('button', { name: 'Open Claude here' }).click();
    await page.waitForURL(/s=s_/);
    await project(page, 'Notes').locator('.chat-row', { hasText: 'Claude' }).waitFor({ timeout: 8000 });
    await send(page, 'please run the tests');
    await pane(page).getByRole('button', { name: 'Allow', exact: true }).waitFor({ timeout: 8000 });
    await project(page, 'Notes').locator('.chat-row em.blocked').waitFor({ timeout: 8000 });
    await page.screenshot({ path: `${SHOTS}/chat-ask.png` });
    await pane(page).getByRole('button', { name: 'Allow', exact: true }).click();
    await said(page, 'All done.');
    await pane(page).locator('.msg-tool [data-slot=trace-collapsible-trigger]').click();
    assert.match(await pane(page).locator('.msg-tool pre').innerText(), /8 passed/);
  });
  await check('answer a question', async () => {
    await send(page, 'which colour');
    await pane(page).getByRole('button', { name: /Blue/ }).click();
    await pane(page).getByRole('button', { name: 'Send answer' }).click();
    await said(page, 'You chose Blue.');
  });
  await check('Enter sends, Stop stops', async () => {
    await pane(page).getByRole('textbox', { name: 'Message' }).fill('wait here');
    await page.keyboard.press('Enter');
    await pane(page).getByLabel('Stop').click();
    await pane(page).locator('.msg-note', { hasText: 'Stopped' }).waitFor({ timeout: 8000 });
    await pane(page).getByLabel('Send').waitFor();
  });
  await check('agent text cannot run script or load things; its files open beside the chat', async () => {
    await send(page, 'edit the note');
    await said(page, 'edited');
    await page.waitForFunction(() => !/working|needs you/.test(document.querySelector('[data-sidebar="sidebar"] .chat-row')?.innerText || ''), null, { timeout: 700 });
    assert.equal(await page.evaluate(() => window.__pwned), undefined);
    assert.equal(await pane(page).locator('.msg-agent img').count(), 0);
    await pane(page).locator('.msg-link', { hasText: 'the note' }).click();
    await page.locator('.split-files .markdown-body', { hasText: 'A file to read' }).waitFor({ timeout: 8000 });
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${SHOTS}/chat-file.png` });
    assert.ok(await pane(page).isVisible());
  });
  await check('open Codex and a terminal from the project; all stay after a reload', async () => {
    await project(page, 'Notes').getByRole('button', { name: 'New in Notes' }).click();
    await pick(page, 'Codex');
    await pane(page).locator('.chat-empty').waitFor({ timeout: 8000 });
    await send(page, 'hello codex');
    await said(page, 'You said: hello codex');
    await project(page, 'Notes').getByRole('button', { name: 'New in Notes' }).click();
    await pick(page, 'Terminal');
    await page.waitForFunction(() => document.querySelector('#term-folder')?.value);
    await dialog(page).getByLabel('Name').fill('shell');
    await dialog(page).getByRole('button', { name: 'Start session' }).click();
    await page.waitForURL(/term=shell/);
    await page.reload();
    await project(page, 'Notes').locator('.chat-row', { hasText: 'hello codex' }).waitFor({ timeout: 8000 });
    await project(page, 'Notes').locator('.chat-row', { hasText: 'please run the tests' }).waitFor();
    await project(page, 'Notes').locator('.session-row', { hasText: 'shell' }).waitFor({ timeout: 8000 });
    await page.screenshot({ path: `${SHOTS}/projects.png` });
    await page.evaluate(() => fetch('/tmux/api/sessions/shell', { method: 'DELETE' }));
  });
  await check('rename, close, find it in History and reopen it', async () => {
    await act(page, 'hello codex', 'Rename');
    await dialog(page).getByLabel('Name').fill('second opinion');
    await dialog(page).getByRole('button', { name: 'Save' }).click();
    await act(page, 'second opinion', 'Close');
    assert.match(await dialog(page).innerText(), /stays in History/);
    await dialog(page).getByRole('button', { name: 'Close session' }).click();
    await side(page).locator('.chat-row', { hasText: 'second opinion' }).waitFor({ state: 'detached' });
    await side(page).getByRole('button', { name: 'History' }).click();
    await side(page).locator('.past-row', { hasText: 'hello codex' }).click();
    await said(page, 'You said: hello codex');
    assert.equal(await pane(page).getByRole('textbox', { name: 'Message' }).count(), 0);
    await pane(page).getByRole('button', { name: 'Reopen as session' }).click();
    await page.waitForURL(/s=s_/);
    await send(page, 'and again');
    await said(page, 'You said: and again');
    await project(page, 'Notes').locator('.chat-row', { hasText: 'hello codex' }).waitFor();
  });
  await check('deleting a project keeps its sessions', async () => {
    await project(page, 'a b').getByRole('button', { name: 'Edit a b' }).click();
    await dialog(page).getByRole('button', { name: 'Delete project' }).click();
    await dialog(page).getByRole('button', { name: /Its sessions stay open/ }).click();
    await project(page, 'a b').waitFor({ state: 'detached' });
  });
  const phone = await open({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  await login(phone);
  await check('phone: open a session from the drawer, nothing spills sideways', async () => {
    await phone.getByLabel(/Toggle navigation/).click();
    await phone.screenshot({ path: `${SHOTS}/projects-phone.png` });
    await side(phone).locator('.chat-row', { hasText: 'please run the tests' }).locator('.session-open').click();
    await said(phone, 'You chose Blue.');
    await send(phone, 'run once more');
    await pane(phone).getByRole('button', { name: 'Deny' }).waitFor({ timeout: 8000 });
    await phone.screenshot({ path: `${SHOTS}/chat-phone.png` });
    assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const box = await pane(phone).getByLabel('Stop').boundingBox();
    assert.ok(box.y + box.height <= 780 && box.x + box.width <= 390, 'composer is on screen');
    await pane(phone).getByRole('button', { name: 'Deny' }).click();
    await said(phone, 'did not run it');
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(outside, []);
  console.log('all chat checks passed');
} finally {
  await browser.close();
}
