'use client';

// Projects in the sidebar: a folder you browse, with the chat and terminal sessions you have open in it.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp, Bell, BellOff, ChevronDown, ChevronRight, Folder, History, MoreHorizontal, Pencil, Plus, X } from 'lucide-react';
import { agentApi, newProject, PROVIDERS, relOf } from '../../lib/chat';
import { hostPath } from '../../lib/terminal/api';
import { listAgents, STATE_LABEL } from '../../lib/terminal/agents';
import { SessionList } from './sessions';
import { wantsHiddenUpdates } from './agents';

export function useWorkspace() {
  const [state, setState] = useState({ projects: [], sessions: [], loaded: false, error: '' });
  const refresh = useCallback(async () => {
    try { setState({ ...(await agentApi('workspace')), loaded: true, error: '' }); }
    catch (e) { setState((old) => ({ ...old, error: e.message })); }
  }, []);
  useEffect(() => {
    refresh();
    const timer = setInterval(() => { if (!document.hidden || wantsHiddenUpdates()) refresh(); }, 3000);
    return () => clearInterval(timer);
  }, [refresh]);
  return { ...state, refresh };
}

const DOT = { needs: 'asking', working: 'running', done: 'finished' };
const SAYS = { needs: 'needs you', working: 'working', done: 'done', idle: 'idle' };
const folderName = (p) => p.split('/').filter(Boolean).pop() || '/';

function ChatRows({ sessions, active, onOpen, onEdit }) {
  return sessions.map((s) => <div key={s.id} className={`session-row chat-row ${active === s.id ? 'session-current' : ''}`}>
    <button className="session-open" onClick={() => onOpen(s.id)} title={s.cwd}>
      <span className={`session-dot ${DOT[s.state] || ''}`}/>
      <span className="session-copy"><b>{s.name}</b><small>{PROVIDERS[s.provider]} · <em className={s.state === 'needs' ? 'blocked' : ''}>{SAYS[s.state]}</em>{s.line && ` · ${s.line}`}</small></span>
    </button>
    <button className="session-tool" onClick={() => onEdit({ type: 'edit', session: s })} aria-label={`Rename ${s.name}`}><Pencil size={13}/></button>
    <button className="session-tool" onClick={() => onEdit({ type: 'close', session: s })} aria-label={`Close ${s.name}`}><X size={14}/></button>
  </div>);
}

export function ProjectList({ workspace, terminals, notify, activeChat, activeTerm, folder, onFolder, onStart, onTerminal, onOpenChat, onEditChat, onOpenTerm, onGo, onEditTerm, onEditProject }) {
  const { projects, sessions, loaded, error } = workspace;
  const [closed, setClosed] = useState([]);
  const [adding, setAdding] = useState(null);
  useEffect(() => { try { setClosed(JSON.parse(localStorage.getItem('homebot-closed-projects') || '[]')); } catch {} }, []);
  const toggle = (id) => setClosed((old) => {
    const next = old.includes(id) ? old.filter((x) => x !== id) : [...old, id];
    try { localStorage.setItem('homebot-closed-projects', JSON.stringify(next)); } catch {}
    return next;
  });
  const known = new Set(projects.map((p) => p.id));
  const blocked = new Set(listAgents(terminals.sessions).filter((a) => a.state === 'blocked').map((a) => a.session));
  const waiting = sessions.filter((s) => s.state === 'needs').length + blocked.size;

  const group = (p) => {
    const mine = (id) => (p.id ? id === p.id : !known.has(id));
    const chats = sessions.filter((s) => mine(s.project));
    const shells = terminals.sessions.filter((s) => mine(s.project));
    const open = !closed.includes(p.id);
    const needs = chats.filter((s) => s.state === 'needs').length + shells.filter((s) => blocked.has(s.name)).length;
    return <div className="project" key={p.id || 'none'} data-project={p.id || 'none'}>
      <div className={`project-head ${p.cwd && folder === p.cwd ? 'project-current' : ''}`}>
        <button className="project-toggle" onClick={() => toggle(p.id)} aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} ${p.label}`}>{open ? <ChevronDown size={13}/> : <ChevronRight size={13}/>}</button>
        <button className="project-name" onClick={() => (p.cwd ? onFolder(p.cwd) : toggle(p.id))} title={p.cwd || p.label}><span>{p.label}</span>{needs > 0 && !open && <span className="count-pill waiting">{needs}</span>}</button>
        <button className="session-tool" onClick={() => setAdding(adding === p.id ? null : p.id)} aria-expanded={adding === p.id} aria-label={`New in ${p.label}`}><Plus size={14}/></button>
        {p.id && <button className="session-tool" onClick={() => onEditProject({ project: p })} aria-label={`Edit ${p.label}`}><MoreHorizontal size={14}/></button>}
      </div>
      {adding === p.id && <div className="project-add">
        {Object.entries(PROVIDERS).map(([key, name]) => <button key={key} onClick={() => { setAdding(null); onStart(key, p); }}>{name}</button>)}
        <button onClick={() => { setAdding(null); onTerminal(p); }}>Terminal</button>
      </div>}
      {open && <div className="project-sessions">
        <ChatRows sessions={chats} active={activeChat} onOpen={onOpenChat} onEdit={onEditChat}/>
        {shells.length > 0 && <SessionList sessions={shells} loaded active={activeTerm} onOpen={onOpenTerm} onGo={onGo}
          onRename={(name) => onEditTerm({ type: 'rename', name, project: p.id })} onClose={(name) => onEditTerm({ type: 'close', name })}/>}
      </div>}
    </div>;
  };

  return <div className="side-section">
    <div className="section-label"><span>PROJECTS</span><span className="section-tools">
      {waiting > 0 && <span className="count-pill waiting">{waiting}</span>}
      <button className="section-add" onClick={notify.toggle} aria-label="Agent notifications" aria-pressed={notify.on} title={notify.on ? 'Notifications on' : 'Notifications off'}>{notify.on ? <Bell size={13}/> : <BellOff size={13}/>}</button>
      <button className="section-add" onClick={() => onEditProject({ cwd: folder })} aria-label="New project" title="New project"><Plus size={14}/></button>
    </span></div>
    {error && <div className="session-note" role="alert">{error}</div>}
    {terminals.error && <div className="session-note" role="status">{terminals.error}</div>}
    {!loaded && !error && <div className="skeleton-nav"><i/><i/><i/></div>}
    {projects.map(group)}
    {group({ id: '', label: 'No project', cwd: '' })}
    {notify.canAllow && <button className="agent-allow" onClick={notify.allow}>Also notify me outside this tab</button>}
  </div>;
}

export function PastChats({ openChats, active, onOpen }) {
  const [shown, setShown] = useState(false);
  const [chats, setChats] = useState(null);
  const [filter, setFilter] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!shown) return;
    const load = () => agentApi('chats').then((d) => { setChats(d.chats); setError(d.errors.join(' · ')); }, (e) => setError(e.message));
    load();
    const timer = setInterval(() => { if (!document.hidden) load(); }, 15000);
    return () => clearInterval(timer);
  }, [shown]);
  const want = filter.trim().toLowerCase();
  const list = (chats || []).filter((c) => !openChats.has(c.id) && (!want || `${c.title} ${c.cwd} ${PROVIDERS[c.provider]}`.toLowerCase().includes(want)));
  return <div className="side-section history">
    <button className="history-toggle" onClick={() => setShown(!shown)} aria-expanded={shown}><History size={13}/><span>HISTORY</span>{shown ? <ChevronDown size={13}/> : <ChevronRight size={13}/>}</button>
    {shown && <>
      <input className="history-filter" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find a past chat…" aria-label="Find a past chat"/>
      {error && <div className="session-note" role="alert">{error}</div>}
      {!chats && !error && <div className="skeleton-nav"><i/><i/></div>}
      {list.slice(0, 40).map((c) => <button key={c.id} className={`agent-row past-row ${active === c.id ? 'agent-current' : ''}`} onClick={() => onOpen(c.id)} title={c.cwd}>
        <span className="session-copy"><b>{c.title}</b><small>{PROVIDERS[c.provider]} · {folderName(c.cwd)}</small></span>
      </button>)}
      {list.length > 40 && <div className="session-note">{list.length - 40} more. Type to narrow them down.</div>}
    </>}
  </div>;
}

function useDialog(open) {
  const ref = useRef(null);
  useEffect(() => { if (open) ref.current.showModal(); else ref.current.close(); }, [open]);
  return ref;
}

// dialog: { type: 'edit' | 'close', session } | null
export function ChatDialog({ dialog, projects, onDone }) {
  const ref = useDialog(dialog);
  const [name, setName] = useState('');
  const [project, setProject] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { if (dialog) { setName(dialog.session.name); setProject(dialog.session.project); setError(''); } }, [dialog]);
  const closing = dialog?.type === 'close';
  async function submit(e) {
    e.preventDefault();
    try {
      await agentApi(`sessions/${dialog.session.id}${closing ? '/close' : ''}`, closing ? {} : { name, project });
      onDone({ closed: closing ? dialog.session.id : '' });
    } catch (err) { setError(err.message); }
  }
  return <dialog className="session-dialog" ref={ref} onClose={() => { if (dialog) onDone(null); }} aria-label={closing ? 'Close session' : 'Rename session'}>
    <form onSubmit={submit}>
      <h2>{closing ? `Close ${dialog.session.name}?` : 'Rename session'}</h2>
      {closing ? <p>Its agent stops. The conversation stays in History.</p> : <>
        <label>Name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required autoFocus/></label>
        <label>Project<select value={project} onChange={(e) => setProject(e.target.value)}><option value="">No project</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
      </>}
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="dialog-actions"><button type="button" onClick={() => onDone(null)}>Cancel</button><button type="submit" className={closing ? 'danger' : 'primary'}>{closing ? 'Close session' : 'Save'}</button></div>
    </form>
  </dialog>;
}

function FolderBrowser({ hostRoot, folder, onPick }) {
  const rel = relOf(hostRoot, folder.trim() || hostRoot);
  const [entries, setEntries] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    if (rel === null) { setEntries([]); setError('Outside the library. You can still use a full path.'); return; }
    let stale = false;
    const timer = setTimeout(async () => {
      const r = await fetch(`/api/files?path=${encodeURIComponent(rel)}`, { cache: 'no-store' });
      const data = await r.json().catch(() => ({}));
      if (stale) return;
      setEntries((data.entries || []).filter((x) => x.kind === 'folder')); setError(r.ok ? '' : data.error || 'Could not open this folder.');
    }, 150);
    return () => { stale = true; clearTimeout(timer); };
  }, [rel]);
  return <div className="folder-browser" role="group" aria-label="Folders">
    {rel ? <button type="button" onClick={() => onPick(hostPath(hostRoot, rel.split('/').slice(0, -1).join('/')))}><ArrowUp size={13}/><span>Up</span></button> : null}
    {entries.map((x) => <button type="button" key={x.path} onClick={() => onPick(hostPath(hostRoot, x.path))}><Folder size={13}/><span>{x.name}</span></button>)}
    {error ? <p>{error}</p> : !entries.length && <p>No folders inside.</p>}
  </div>;
}

// dialog: { cwd } for a new one, { project } to change one, or null
export function ProjectDialog({ dialog, projects, hostRoot, onDone }) {
  const ref = useDialog(dialog);
  const [name, setName] = useState('');
  const [cwd, setCwd] = useState('');
  const [typed, setTyped] = useState(false);
  const [sure, setSure] = useState(false);
  const [error, setError] = useState('');
  const editing = dialog?.project;
  useEffect(() => {
    if (!dialog) return;
    const start = dialog.project?.cwd ?? dialog.cwd ?? hostRoot;
    setName(dialog.project?.label || ''); setCwd(start); setTyped(!!dialog.project); setSure(false); setError('');
  }, [dialog, hostRoot]);
  const label = typed ? name : folderName(cwd);
  async function save(list, result) {
    try { await agentApi('projects', { projects: list }); onDone(result); } catch (err) { setError(err.message); }
  }
  function submit(e) {
    e.preventDefault();
    const folder = cwd.trim().replace(/(.)\/+$/, '$1');
    if (editing) return save(projects.map((p) => (p.id === editing.id ? { ...p, label, cwd: folder } : p)), {});
    const made = newProject(projects, label, folder);
    return save([...projects, made], { made });
  }
  const at = editing ? projects.findIndex((p) => p.id === editing.id) : -1;
  const move = (by) => { const list = [...projects]; [list[at], list[at + by]] = [list[at + by], list[at]]; save(list, {}); };
  return <dialog className="session-dialog project-dialog" ref={ref} onClose={() => { if (dialog) onDone(null); }} aria-label={editing ? 'Edit project' : 'New project'}>
    <form onSubmit={submit}>
      <h2>{editing ? 'Edit project' : 'New project'}</h2>
      <label>Folder<input value={cwd} onChange={(e) => setCwd(e.target.value)} spellCheck={false} required/></label>
      {dialog && <FolderBrowser hostRoot={hostRoot} folder={cwd} onPick={setCwd}/>}
      <label>Name<input value={label} onChange={(e) => { setName(e.target.value); setTyped(true); }} maxLength={40} required/></label>
      {error && <div className="form-error" role="alert">{error}</div>}
      {editing && <div className="project-tools">
        <button type="button" onClick={() => move(-1)} disabled={at <= 0}>Move up</button>
        <button type="button" onClick={() => move(1)} disabled={at < 0 || at >= projects.length - 1}>Move down</button>
        <button type="button" className="danger-text" onClick={() => (sure ? save(projects.filter((p) => p.id !== editing.id), {}) : setSure(true))}>{sure ? 'Delete? Its sessions stay open' : 'Delete project'}</button>
      </div>}
      <div className="dialog-actions"><button type="button" onClick={() => onDone(null)}>Cancel</button><button type="submit" className="primary">{editing ? 'Save' : 'Create project'}</button></div>
    </form>
  </dialog>;
}
