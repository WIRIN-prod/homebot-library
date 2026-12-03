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

export function resetsIn(at, now) {
  const mins = Math.ceil((at - now) / 60_000);
  if (mins <= 0) return 'now';
  const days = Math.floor(mins / 1440), hours = Math.floor((mins % 1440) / 60);
  return days ? `${days}d ${hours}h` : hours ? `${hours}h ${mins % 60}m` : `${mins}m`;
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
export function linkTarget(hostRoot, href, cwd = '', home = '') {
  if (/^(https?|mailto):/i.test(href)) return { url: href };
  if (!href || /^([a-z][\w+.-]*:\D|\/\/|#)/i.test(href)) return {};
  let name = href.replace(/#.*$/, '').replace(/(:\d+)+$/, '');
  try { name = decodeURIComponent(name); } catch {}
  if (name.startsWith('~/')) { if (!home) return {}; name = home + name.slice(1); }
  const file = libraryPath(hostRoot, name, cwd);
  return file ? { file } : {};
}

const FILE_NAME = /(\.(md|mdx|txt|rst|log|jsx?|mjs|cjs|tsx?|py|go|rs|java|kt|c|h|cpp|hpp|cs|php|rb|swift|sh|html?|css|scss|jsonc?|ya?ml|toml|xml|sql|ini|conf|env|lock|gradle|diff|patch|csv|tsv|ipynb|vue|svelte|pdf|png|jpe?g|gif|webp|svg|mp4|webm|mov|mp3|wav|m4a|apk|zip|gz|tar|docx|xlsx|pptx|service)|(^|\/)(Dockerfile|Makefile|Caddyfile|LICENSE|README))$/i;

// does this read as a file or folder on the server? (not a command, a web path or a package name)
export function pathLike(text) {
  const name = text.replace(/(:\d+)+$/, '');
  const rooted = /^(~\/|\/(?!\/))/.test(name);
  if (!name || /\n|:|^-|^\/\//.test(name) || (/\s/.test(name) && (!rooted || / -/.test(name)))) return false;
  if (/^(~\/|\/home\/)/.test(name)) return true;
  if (name.endsWith('/')) return /^[^@].*\/[^/]+\/$/.test(name);
  return FILE_NAME.test(name);
}

// in prose: something with a slash, standing on its own
const IN_TEXT = /(?<![^\s([{"'“])(?:~\/|\.{0,2}\/)?(?:[\w.@+-]+\/)+[\w.@+-]*(?::\d+)*|(?<![^\s([{"'“])\/home\/[\w.@+-]+/g;
const asLink = (url, child) => ({ type: 'link', url, children: [child] });
const bare = (path) => path.replace(/(:\d+)+$/, ''); // "a.js:12" would read as an address of kind "a.js:"

function split(value) {
  const out = [];
  let done = 0;
  for (const m of value.matchAll(IN_TEXT)) {
    const found = m[0].replace(/[.]+$/, '');
    if (!pathLike(found)) continue;
    if (m.index > done) out.push({ type: 'text', value: value.slice(done, m.index) });
    out.push(asLink(bare(found), { type: 'text', value: found }));
    done = m.index + found.length;
  }
  if (!out.length) return [{ type: 'text', value }];
  if (done < value.length) out.push({ type: 'text', value: value.slice(done) });
  return out;
}

// a remark plugin: paths and addresses an agent writes become links
export const linkPaths = () => function visit(node) {
  if (!node.children || node.type === 'link' || node.type === 'linkReference') return;
  node.children = node.children.flatMap((child) => {
    if (child.type === 'text') return split(child.value);
    if (child.type === 'inlineCode') {
      if (/^https?:\/\/\S+$/.test(child.value)) return [asLink(child.value, child)];
      return [pathLike(child.value) ? asLink(bare(child.value), child) : child];
    }
    visit(child);
    return [child];
  });
};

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
