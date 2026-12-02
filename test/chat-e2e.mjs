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
const said = (page, text) => pane(page).locator('.msg-agent', { hasText: text }).last().waitFor({ timeout: 8000 });
const send = async (page, text) => { await pane(page).getByLabel('Message').fill(text); await pane(page).getByLabel('Send').click(); };

try {
  const page = await open({ viewport: { width: 1400, height: 860 } });
  await check('signed out: nothing from the agent service', async () => {
    assert.equal(await api(page, '/agents/api/chats'), 401);
    assert.equal(await api(page, '/agents/api/chats', { provider: 'claude', cwd: '/tmp', text: 'x' }), 401);
  });
  await login(page);
  await check('a page from elsewhere cannot start a chat', async () => {
    const r = await page.request.post(`${BASE}/agents/api/chats`, { headers: { origin: 'https://evil.example' }, data: { provider: 'claude', cwd: '/tmp', text: 'x' } });
    assert.equal(r.status(), 403);
  });
  await check('start a chat from a folder; approve with a button', async () => {
    await page.goto(`${BASE}/?path=${encodeURIComponent("a b/it's ü")}`);
    await page.getByRole('button', { name: 'New chat here' }).click();
    assert.equal(await pane(page).getByLabel('Folder').inputValue(), FOLDER);
    await pane(page).getByLabel('Message').fill('please run the tests');
    await pane(page).getByRole('button', { name: 'Start chat' }).click();
    await pane(page).getByRole('button', { name: 'Allow', exact: true }).waitFor({ timeout: 8000 });
    await page.locator('aside .chat-row em.blocked').waitFor({ timeout: 8000 });
    await page.screenshot({ path: `${SHOTS}/chat-ask.png` });
    await pane(page).getByRole('button', { name: 'Allow', exact: true }).click();
    await said(page, 'All done.');
    await pane(page).locator('.msg-tool summary').click();
    assert.match(await pane(page).locator('.msg-tool pre').innerText(), /8 passed/);
  });
  await check('answer a question', async () => {
    await send(page, 'which colour');
    await pane(page).getByRole('button', { name: /Blue/ }).click();
    await pane(page).getByRole('button', { name: 'Send answer' }).click();
    await said(page, 'You chose Blue.');
  });
  await check('Enter sends, Stop stops', async () => {
    await pane(page).getByLabel('Message').fill('wait here');
    await page.keyboard.press('Enter');
    await pane(page).getByLabel('Stop').click();
    await pane(page).locator('.msg-note', { hasText: 'Stopped' }).waitFor({ timeout: 8000 });
    await pane(page).getByLabel('Send').waitFor();
  });
  await check('agent text cannot run script or load things; its files open beside the chat', async () => {
    await send(page, 'edit the note');
    await said(page, 'edited');
    await page.waitForFunction(() => !/working|needs you/.test(document.querySelector('aside .chat-row')?.innerText || ''), null, { timeout: 700 });
    assert.equal(await page.evaluate(() => window.__pwned), undefined);
    assert.equal(await pane(page).locator('.msg-agent img').count(), 0);
    await pane(page).locator('.msg-link', { hasText: 'the note' }).click();
    await page.locator('.split-files .markdown-body', { hasText: 'A file to read' }).waitFor({ timeout: 8000 });
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${SHOTS}/chat-file.png` });
    assert.ok(await pane(page).isVisible());
  });
  await check('reload keeps the conversation; Codex chats join the same list', async () => {
    await page.reload();
    await said(page, 'You chose Blue.');
    await page.getByRole('button', { name: 'New chat', exact: true }).click();
    await pane(page).getByRole('radio', { name: 'Codex' }).click();
    await pane(page).getByLabel('Message').fill('hello codex');
    await pane(page).getByRole('button', { name: 'Start chat' }).click();
    await said(page, 'You said: hello codex');
    await page.locator('aside .chat-row', { hasText: 'hello codex' }).waitFor({ timeout: 8000 });
    assert.ok(await page.locator('aside .chat-row').count() >= 2);
    await page.screenshot({ path: `${SHOTS}/chat-codex.png` });
  });
  const phone = await open({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  await login(phone);
  await check('phone: open a chat from the drawer, nothing spills sideways', async () => {
    await phone.getByLabel(/Toggle navigation/).click();
    await phone.locator('aside .chat-row', { hasText: 'please run the tests' }).first().click();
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
