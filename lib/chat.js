// Chats with Claude and Codex, reached through Homebot's proxy at /agents. Caddy adds the key.
export const PROVIDERS = { claude: 'Claude', codex: 'Codex' };
const MODES = [['ask', 'Ask before acting'], ['edits', 'Allow edits'], ['read', 'Read only / plan'], ['auto', 'Auto']];
export const modesFor = (provider) => MODES.filter(([value]) => value !== 'auto' || provider === 'claude');

const ATTACHED = '\n\nAttached files:\n';
// a sent message names its files at the end; shown as chips rather than paths
export function splitAttached(text) {
  const at = text.lastIndexOf(ATTACHED);
  return at < 0 ? { text, files: [] } : { text: text.slice(0, at), files: text.slice(at + ATTACHED.length).split('\n').filter(Boolean) };
}
// uploads are saved as <8 hex>-<name>
export const fileName = (path) => path.split('/').pop().replace(/^[0-9a-f]{8}-/, '');

export async function uploadFile(file) {
  let response;
  try {
    response = await fetch(`/agents/api/uploads?name=${encodeURIComponent(file.name || 'pasted.png')}`, { method: 'POST', body: file, headers: { 'content-type': 'application/octet-stream' } });
  } catch { throw new Error('Can’t reach the agent service.'); }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'The file could not be uploaded.');
  return data.path;
}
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
  if (e.type === 'snapshot') return { items: e.items, asks: e.asks, state: e.state, mode: e.mode, queue: e.queue || [] };
  if (view && e.type === 'queue') return { ...view, queue: e.queue };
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

// side chats are not agents of their own: they live in a sheet over their chat
export const agentsOf = (sessions) => sessions.filter((s) => !s.side).map((s) => ({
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

export function toolKind(name) {
  if (/^(Bash|Run|BashOutput|KillShell)$/.test(name)) return 'shell';
  if (/^(Edit|Write|MultiEdit|NotebookEdit|Edit files)$/.test(name)) return 'edit';
  if (/^(Read|NotebookRead)$/.test(name)) return 'read';
  if (/^(Grep|Glob|LS|ToolSearch)$/.test(name)) return 'search';
  if (/^(WebFetch|WebSearch|Web search)$/.test(name)) return 'web';
  if (/^(Task|Agent|TodoWrite|Skill)/.test(name)) return 'task';
  return /^mcp__|: /.test(name) ? 'mcp' : 'other';
}

// paths inside the chat's folder are shown from it, the home folder as ~
export function shortened(text, cwd) {
  const inside = cwd && cwd !== '/' ? text.split(`${cwd.replace(/\/$/, '')}/`).join('') : text;
  return inside.replace(/(^|[\s='"])\/home\/[^/\s'"]+(?=\/)/g, '$1~');
}

// the transcript as rows: three or more steps in a row become one, and each reply is marked where it starts
export function transcript(items, thinking) {
  const rows = [];
  const step = (i) => i.kind === 'tool' || i.kind === 'thinking';
  const shown = items.filter((i) => (thinking || i.kind !== 'thinking') && !(i.kind === 'assistant' && !i.text));
  for (let at = 0; at < shown.length;) {
    let end = at;
    while (end < shown.length && step(shown[end])) end++;
    const reply = shown[at].kind !== 'user' && shown[at].kind !== 'note' && (!rows.length || rows.at(-1).user);
    const group = end - at >= 3 ? shown.slice(at, end) : null;
    rows.push({ id: shown[at].id, reply, user: shown[at].kind === 'user', ...(group ? { steps: group } : { item: shown[at] }) });
    at = group ? end : at + 1;
  }
  return rows;
}

export function stepSummary(items) {
  const names = new Map();
  for (const i of items) if (i.kind === 'tool') names.set(i.name, (names.get(i.name) || 0) + 1);
  return [`${items.length} steps`, [...names].map(([name, n]) => (n > 1 ? `${name} ×${n}` : name)).join(', ')].filter(Boolean).join(' · ');
}
