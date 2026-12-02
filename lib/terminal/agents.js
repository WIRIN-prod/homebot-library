// Agents as the tmuxlab server reports them, and which changes are worth a notification.

export const STATE_LABEL = { blocked: 'needs you', done: 'done', working: 'working', idle: 'idle' };
const byName = new Intl.Collator(undefined, { numeric: true });

// every agent pane, in a fixed order: rows must not jump under the finger
export function listAgents(sessions) {
  const list = [];
  for (const s of sessions) for (const w of s.windows) for (const p of w.panes || []) {
    if (!p.agent) continue;
    list.push({ ...p.agent, key: p.id, session: s.name, window: w.index, windowName: w.name, windows: s.windows.length, pane: p.index,
      line: p.prompt?.question || p.status?.last || '' });
  }
  return list.sort((a, b) => byName.compare(a.session, b.session) || a.window - b.window || a.pane - b.pane);
}

// seen: pane -> state from the last read (null before the first one: what was already waiting is not news)
export function agentNews(seen, list) {
  const news = [];
  for (const a of list) {
    const was = seen?.get(a.key);
    if (was === undefined || was === a.state) continue;
    if (a.state === 'blocked') news.push({ ...a, kind: 'blocked' });
    else if (was === 'working' && (a.state === 'done' || a.state === 'idle')) news.push({ ...a, kind: 'done' });
  }
  return { news, seen: new Map(list.map((a) => [a.key, a.state])) };
}
