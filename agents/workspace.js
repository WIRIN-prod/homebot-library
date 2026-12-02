// Projects and open sessions, kept in one small file. A session stays until you close it; its conversation
// belongs to Claude or Codex, so closing one only removes it from here.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { EFFORT_RE, fail, isFolder, modeFits, MODEL_RE } from './check.js';

const ID_RE = /^[\w.-]{1,64}$/;
const LABELS = { claude: 'Claude', codex: 'Codex' };
const title = (s) => s.replace(/\s+/g, ' ').trim().slice(0, 60);
const project = (p) => ({ id: p.id, label: p.label.trim(), cwd: p.cwd || '' });
const wellFormed = (p) => p && ID_RE.test(p.id || '') && typeof p.label === 'string' && p.label.trim() && p.label.trim().length <= 40;

function read(file, seed) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    let projects = [];
    try { projects = JSON.parse(fs.readFileSync(seed, 'utf8')).filter(wellFormed).map(project); } catch {} // tmuxlab's, once
    return { projects, sessions: [] };
  }
  try {
    const data = JSON.parse(text);
    if (Array.isArray(data.projects) && Array.isArray(data.sessions)) return data;
  } catch {}
  throw new Error(`${file} is damaged. Fix or move it; it will not be overwritten.`);
}

export function createWorkspace({ hub, file, seed = '' }) {
  const state = read(file, seed);
  const busy = new Set(); // sessions whose first message is on its way
  const save = () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(state, null, 2), { mode: 0o600 });
    fs.renameSync(`${file}.tmp`, file);
  };
  save();

  const get = (id) => { const s = state.sessions.find((x) => x.id === id); if (!s) throw fail(404, 'That session is closed.'); return s; };
  const projectId = (id) => { if (id && !state.projects.some((p) => p.id === id)) throw fail(400, 'No such project.'); return id || ''; };
  const holding = (cwd) => state.projects.filter((p) => p.cwd && (cwd === p.cwd || cwd.startsWith(`${p.cwd.replace(/\/$/, '')}/`))).sort((a, b) => b.cwd.length - a.cwd.length)[0]?.id || '';
  const add = (fields) => {
    const s = { id: `s_${crypto.randomBytes(6).toString('hex')}`, project: '', mode: 'ask', model: '', effort: '', chat: '', named: false, created: Date.now(), ...fields };
    state.sessions.push(s);
    save();
    return s;
  };
  // the hub keeps these conversations running, and knows them even when they drop off the recent list
  hub.use((key) => { const s = state.sessions.find((x) => x.chat === key); return s && { cwd: s.cwd, title: s.name, created: s.created, mode: s.mode, model: s.model, effort: s.effort }; });

  const checkMode = (provider, mode) => { if (!modeFits(provider, mode)) throw fail(400, 'Unknown permission setting.'); };
  const checkModel = (model) => { if (model && !MODEL_RE.test(model)) throw fail(400, 'Model names use letters, digits, dots, dashes and colons.'); };
  const checkEffort = (effort) => { if (!EFFORT_RE.test(effort)) throw fail(400, 'Unknown effort level.'); };

  return {
    view() {
      return { projects: state.projects, sessions: state.sessions.map((s) => ({ ...s, ...(busy.has(s.id) ? { state: 'working', line: '' } : hub.state(s.chat)) })) };
    },
    saveProjects(list) {
      if (!Array.isArray(list) || list.length > 200 || !list.every(wellFormed)) throw fail(400, 'Give each project a name of up to 40 characters.');
      if (new Set(list.map((p) => p.id)).size !== list.length) throw fail(400, 'Two projects share an id.');
      const next = list.map(project);
      // an unchanged folder may have vanished since; only new or changed ones must exist
      for (const p of next) if (p.cwd && state.projects.find((o) => o.id === p.id)?.cwd !== p.cwd && !isFolder(p.cwd)) throw fail(400, `That folder does not exist: ${p.cwd}`);
      state.projects = next;
      for (const s of state.sessions) if (!next.some((p) => p.id === s.project)) s.project = '';
      save();
    },
    createSession({ provider, cwd, project: id, name, mode = 'ask', model = '', effort = '' }) {
      if (!hub.providers.includes(provider)) throw fail(400, 'Unknown agent.');
      if (!isFolder(cwd)) throw fail(400, 'That folder does not exist.');
      checkMode(provider, mode); checkModel(model); checkEffort(effort);
      return add({ provider, cwd, project: projectId(id), mode, model, effort, name: title(name || '') || LABELS[provider], named: !!title(name || '') });
    },
    async reopen(chat) {
      const open = state.sessions.find((s) => s.chat === chat);
      if (open) return open;
      const found = await hub.info(chat);
      return add({ provider: found.provider, cwd: found.cwd, chat, project: holding(found.cwd), name: title(found.title) || LABELS[found.provider], named: true });
    },
    updateSession(id, { name, project: to, mode, model, effort }) {
      const s = get(id);
      if (to !== undefined) s.project = projectId(to);
      if (name !== undefined) { if (!title(name)) throw fail(400, 'Give it a name.'); s.name = title(name); s.named = true; }
      // check everything before changing anything
      if (mode !== undefined) checkMode(s.provider, mode);
      if (model !== undefined) checkModel(model);
      if (effort !== undefined) checkEffort(effort);
      for (const [key, value] of Object.entries({ mode, model, effort })) if (value !== undefined) s[key] = value;
      save();
      return s;
    },
    async send(id, { text, mode, files = [] }) {
      const s = get(id);
      if (busy.has(id)) throw fail(409, 'It is still starting.');
      if (mode && mode !== s.mode) { checkMode(s.provider, mode); s.mode = mode; save(); }
      const full = files.length ? `${text}\n\nAttached files:\n${files.join('\n')}` : text;
      if (s.chat) { const { queued } = await hub.send(s.chat, full, s.mode, files); return { chat: s.chat, queued }; }
      busy.add(id);
      try {
        const chat = await hub.create({ provider: s.provider, cwd: s.cwd, text: full, files, mode: s.mode, model: s.model, effort: s.effort });
        if (!state.sessions.includes(s)) { hub.release(chat); throw fail(404, 'That session is closed.'); }
        s.chat = chat;
        if (!s.named) { s.name = title(text); s.named = true; }
        save();
        return { chat, queued: false };
      } finally { busy.delete(id); }
    },
    // a copy of the conversation up to `before` (all of it without), as a new session; the original is untouched
    async fork(id, { before, side }) {
      const s = get(id);
      if (!s.chat) throw fail(400, 'There is nothing to fork yet.');
      const chat = await hub.fork(s.chat, before);
      if (side) for (const old of state.sessions.filter((x) => x.side === s.id)) this.closeSession(old.id); // a page reload can leave one behind
      return add({ provider: s.provider, cwd: s.cwd, project: s.project, mode: s.mode, model: s.model, effort: s.effort, chat,
        name: title(`${s.name} (${side ? 'side chat' : 'fork'})`), named: true, ...(side ? { side: s.id } : {}) });
    },
    closeSession(id) {
      const gone = [get(id), ...state.sessions.filter((x) => x.side === id)];
      state.sessions = state.sessions.filter((x) => !gone.includes(x));
      save();
      for (const s of gone) if (s.chat) hub.release(s.chat);
    },
  };
}
