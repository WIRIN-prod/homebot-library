// Chats with Claude and Codex, reached through Homebot's proxy at /agents. Caddy adds the key.
export const PROVIDERS = { claude: 'Claude', codex: 'Codex' };
export const MODES = [['ask', 'Ask before acting'], ['edits', 'Allow edits'], ['read', 'Read only / plan']];
const STATE = { needs: 'blocked' };

export async function agentApi(path, body) {
  let response;
  try {
    response = await fetch(`/agents/api/${path}`, {
      method: body ? 'POST' : 'GET', cache: 'no-store', signal: AbortSignal.timeout(70000),
      headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body),
    });
  } catch { throw new Error('Can’t reach the agent service.'); }
  if (response.status === 401) location.reload();
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Can’t reach the agent service.');
  return data;
}

export const eventsUrl = (id) => `/agents/api/chats/${id}/events`;

export function applyEvent(view, e) {
  if (e.type === 'snapshot') return { items: e.items, asks: e.asks, state: e.state, mode: e.mode };
  if (!view) return view;
  if (e.type === 'item') {
    const at = view.items.findIndex((i) => i.id === e.item.id);
    return { ...view, items: at < 0 ? [...view.items, e.item] : view.items.with(at, e.item) };
  }
  if (e.type === 'delta') return { ...view, items: view.items.map((i) => (i.id === e.id ? { ...i, text: i.text + e.text } : i)) };
  if (e.type === 'asks') return { ...view, asks: e.asks };
  if (e.type === 'state') return { ...view, state: e.state };
  return view;
}

export const agentsOf = (sessions) => sessions.map((s) => ({
  key: s.id, session: s.id, agent: PROVIDERS[s.provider], label: s.name, state: STATE[s.state] || s.state, line: s.line, since: STATE[s.state] || s.state, chat: true,
}));

// "" for the library's own folder, null for a folder outside it
export function relOf(hostRoot, folder) {
  return (folder.replace(/\/+$/, '') === hostRoot.replace(/\/+$/, '') ? '' : libraryPath(hostRoot, folder));
}

export const projectFor = (projects, cwd) => projects.filter((p) => p.cwd && (cwd === p.cwd || cwd.startsWith(`${p.cwd.replace(/\/$/, '')}/`))).sort((a, b) => b.cwd.length - a.cwd.length)[0];

export function newProject(projects, label, cwd) {
  const base = label.toLowerCase().replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 56) || 'project';
  let id = base;
  for (let n = 2; projects.some((p) => p.id === id); n++) id = `${base}-${n}`;
  return { id, label: label.trim(), cwd };
}

// where an agent's file sits in the library, or null if it is outside it
export function libraryPath(hostRoot, file, cwd = '') {
  const root = hostRoot.replace(/\/$/, '');
  const parts = [];
  for (const p of (file.startsWith('/') ? file : `${cwd}/${file}`).split('/')) {
    if (p === '..') parts.pop(); else if (p && p !== '.') parts.push(p);
  }
  const full = `/${parts.join('/')}`;
  return full.startsWith(`${root}/`) ? full.slice(root.length + 1) : null;
}


// where a link in an agent's reply may lead
export function linkTarget(hostRoot, href, cwd = '') {
  if (/^(https?|mailto):/i.test(href)) return { url: href };
  if (!href || /^([a-z][\w+.-]*:\D|\/\/|#)/i.test(href)) return {};
  let name = href.replace(/#.*$/, '').replace(/(:\d+)+$/, '');
  try { name = decodeURIComponent(name); } catch {}
  const file = libraryPath(hostRoot, name, cwd);
  return file ? { file } : {};
}
