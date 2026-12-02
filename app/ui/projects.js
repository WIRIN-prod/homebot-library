'use client';

// Projects in the sidebar: a folder you browse, with the chat and terminal sessions you have open in it.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp, Bell, BellOff, Bot, ChevronRight, Code2, Folder, FolderPlus, History, MoreHorizontal, Pencil, Plus, SquareTerminal, X } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarMenu, SidebarMenuAction, SidebarMenuButton, SidebarMenuItem, SidebarMenuSkeleton, SidebarMenuSub } from '@/components/ui/sidebar';
import SessionRow from './session-row';
import { Problem, ProjectSelect, useLast } from './forms';
import { agentApi, newProject, PROVIDERS, relOf } from '../../lib/chat';
import { hostPath } from '../../lib/terminal/api';
import { listAgents } from '../../lib/terminal/agents';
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

const ICONS = { claude: Bot, codex: Code2 };
const TONES = { claude: 'text-claude!', codex: 'text-codex!' };

function ChatRows({ sessions, active, onOpen, onEdit }) {
  return sessions.map((s) => <SessionRow key={s.id} className="chat-row" name={s.name} title={s.cwd} active={active === s.id} state={DOT[s.state]} icon={ICONS[s.provider]} tone={TONES[s.provider]}
    onOpen={() => onOpen(s.id)} onRename={() => onEdit({ type: 'edit', session: s })} onClose={() => onEdit({ type: 'close', session: s })}>
    {PROVIDERS[s.provider]} · <em className={s.state === 'needs' ? 'blocked font-medium text-warning not-italic' : 'not-italic'}>{SAYS[s.state]}</em>{s.line && ` · ${s.line}`}
  </SessionRow>);
}



export function ProjectList({ workspace, terminals, notify, activeChat, activeTerm, folder, onFolder, onStart, onTerminal, onOpenChat, onEditChat, onOpenTerm, onGo, onEditTerm, onEditProject }) {
  const { projects, loaded, error } = workspace;
  const sessions = workspace.sessions.filter((s) => !s.side); // side chats live in their own sheet
  const [closed, setClosed] = useState([]);
  useEffect(() => { try { setClosed(JSON.parse(localStorage.getItem('homebot-closed-projects') || '[]')); } catch {} }, []);
  const setOpen = (id, open) => setClosed((old) => {
    const next = open ? old.filter((x) => x !== id) : [...old.filter((x) => x !== id), id];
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
    return <Collapsible key={p.id || 'none'} open={open} onOpenChange={(next) => setOpen(p.id, next)} render={<SidebarMenuItem className="project" data-project={p.id || 'none'}/>}>
      <div className="flex items-center">
        <CollapsibleTrigger render={<Button variant="ghost" size="icon-xs"/>} aria-label={`${open ? 'Collapse' : 'Expand'} ${p.label}`}><ChevronRight className={open ? 'rotate-90' : ''}/></CollapsibleTrigger>
        <SidebarMenuButton className="project-name min-w-0 flex-1" isActive={!!p.cwd && folder === p.cwd} onClick={() => (p.cwd ? onFolder(p.cwd) : setOpen(p.id, !open))} title={p.cwd || p.label}>
          <span>{p.label}</span>{needs > 0 && !open && <Badge className="count-pill ml-auto bg-warning text-background">{needs}</Badge>}
        </SidebarMenuButton>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-xs"/>} aria-label={`New in ${p.label}`}><Plus/></DropdownMenuTrigger>
          <DropdownMenuContent className="w-40">
            <DropdownMenuGroup>
              {Object.entries(PROVIDERS).map(([key, name]) => { const Icon = ICONS[key]; return <DropdownMenuItem key={key} onClick={() => onStart(key, p)}><Icon/>{name}</DropdownMenuItem>; })}
              <DropdownMenuItem onClick={() => onTerminal(p)}><SquareTerminal/>Terminal</DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        {p.id && <Button variant="ghost" size="icon-xs" onClick={() => onEditProject({ project: p })} aria-label={`Edit ${p.label}`}><MoreHorizontal/></Button>}
      </div>
      <CollapsibleContent>
        {(chats.length > 0 || shells.length > 0) && <SidebarMenuSub className="mr-0 pr-0">
          <ChatRows sessions={chats} active={activeChat} onOpen={onOpenChat} onEdit={onEditChat}/>
          {shells.length > 0 && <SessionList sessions={shells} active={activeTerm} onOpen={onOpenTerm} onGo={onGo}
            onRename={(name) => onEditTerm({ type: 'rename', name, project: p.id })} onClose={(name) => onEditTerm({ type: 'close', name })}/>}
        </SidebarMenuSub>}
      </CollapsibleContent>
    </Collapsible>;
  };

  return <SidebarGroup>
    <SidebarGroupLabel className="gap-1">
      <span className="flex-1 font-semibold tracking-wider uppercase">Projects</span>
      {waiting > 0 && <Badge className="count-pill bg-warning text-background">{waiting}</Badge>}
      <Button variant="ghost" size="icon-xs" onClick={notify.toggle} aria-label="Agent notifications" aria-pressed={notify.on} title={notify.on ? 'Notifications on' : 'Notifications off'}>{notify.on ? <Bell/> : <BellOff/>}</Button>
      <Button variant="ghost" size="icon-xs" onClick={() => onEditProject({ cwd: folder })} aria-label="New project" title="New project"><FolderPlus/></Button>
    </SidebarGroupLabel>
    <SidebarGroupContent className="flex flex-col gap-1">
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      {terminals.error && <Alert role="status"><AlertDescription>{terminals.error}</AlertDescription></Alert>}
      <SidebarMenu>
        {!loaded && !error && <><SidebarMenuSkeleton/><SidebarMenuSkeleton/></>}
        {projects.map(group)}
        {group({ id: '', label: 'No project', cwd: '' })}
      </SidebarMenu>
      {notify.canAllow && <Button variant="secondary" size="sm" onClick={notify.allow}>Also notify me outside this tab</Button>}
    </SidebarGroupContent>
  </SidebarGroup>;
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
  return <Collapsible open={shown} onOpenChange={setShown} render={<SidebarGroup/>}>
    <SidebarGroupLabel render={<CollapsibleTrigger/>} className="cursor-pointer gap-2"><History/><span className="flex-1 text-left">History</span><ChevronRight className={shown ? 'rotate-90' : ''}/></SidebarGroupLabel>
    <CollapsibleContent>
      <SidebarGroupContent className="flex flex-col gap-1">
        <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find a past chat…" aria-label="Find a past chat"/>
        {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
        <SidebarMenu>
          {!chats && !error && <><SidebarMenuSkeleton/><SidebarMenuSkeleton/></>}
          {list.slice(0, 40).map((c) => <SidebarMenuItem key={c.id}>
            <SidebarMenuButton className="past-row h-auto" isActive={active === c.id} onClick={() => onOpen(c.id)} title={c.cwd}>
              <div className="min-w-0"><div className="truncate">{c.title}</div><div className="truncate text-xs text-muted-foreground">{PROVIDERS[c.provider]} · {folderName(c.cwd)}</div></div>
            </SidebarMenuButton>
          </SidebarMenuItem>)}
        </SidebarMenu>
        {list.length > 40 && <p className="px-2 text-xs text-muted-foreground">{list.length - 40} more. Type to narrow them down.</p>}
      </SidebarGroupContent>
    </CollapsibleContent>
  </Collapsible>;
}

// dialog: { type: 'edit' | 'close', session } | null
export function ChatDialog({ dialog, projects, onDone }) {
  const shown = useLast(dialog);
  const [name, setName] = useState('');
  const [project, setProject] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { if (dialog) { setName(dialog.session.name); setProject(dialog.session.project); setError(''); } }, [dialog]);
  const closing = shown?.type === 'close';
  async function submit(e) {
    e?.preventDefault();
    try {
      await agentApi(`sessions/${dialog.session.id}${closing ? '/close' : ''}`, closing ? {} : { name, project });
      onDone({ closed: closing ? dialog.session.id : '' });
    } catch (err) { setError(err.message); }
  }
  const cancel = (open) => { if (!open) onDone(null); };
  if (closing) return <AlertDialog open={!!dialog} onOpenChange={cancel}>
    <AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle className="wrap-anywhere">Close {shown.session.name}?</AlertDialogTitle><AlertDialogDescription>Its agent stops. The conversation stays in History.</AlertDialogDescription></AlertDialogHeader>
      <Problem>{error}</Problem>
      <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><Button variant="destructive" onClick={submit}>Close session</Button></AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
  return <Dialog open={!!dialog} onOpenChange={cancel}>
    <DialogContent>
      <DialogHeader><DialogTitle>Rename session</DialogTitle></DialogHeader>
      <form onSubmit={submit}>
        <FieldGroup>
          <Field><FieldLabel htmlFor="chat-name">Name</FieldLabel><Input id="chat-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required autoFocus/></Field>
          <Field><FieldLabel htmlFor="chat-project">Project</FieldLabel><ProjectSelect id="chat-project" value={project} onChange={setProject} projects={projects}/></Field>
          <Problem>{error}</Problem>
          <DialogFooter><Button type="button" variant="outline" onClick={() => onDone(null)}>Cancel</Button><Button type="submit">Save</Button></DialogFooter>
        </FieldGroup>
      </form>
    </DialogContent>
  </Dialog>;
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
  const row = (key, label, Icon, to) => <Button key={key} type="button" variant="ghost" size="sm" className="justify-start" onClick={() => onPick(to)}><Icon data-icon="inline-start"/><span className="truncate">{label}</span></Button>;
  return <ScrollArea className="h-44 rounded-lg border">
    <div className="flex flex-col p-1" role="group" aria-label="Folders">
      {rel ? row('..', 'Up', ArrowUp, hostPath(hostRoot, rel.split('/').slice(0, -1).join('/'))) : null}
      {entries.map((x) => row(x.path, x.name, Folder, hostPath(hostRoot, x.path)))}
      {error ? <p className="p-2 text-sm text-muted-foreground">{error}</p> : !entries.length && <p className="p-2 text-sm text-muted-foreground">No folders inside.</p>}
    </div>
  </ScrollArea>;
}

// dialog: { cwd } for a new one, { project } to change one, or null
export function ProjectDialog({ dialog, projects, hostRoot, onDone }) {
  const [name, setName] = useState('');
  const [cwd, setCwd] = useState('');
  const [typed, setTyped] = useState(false);
  const [sure, setSure] = useState(false);
  const [error, setError] = useState('');
  const shown = useLast(dialog);
  const editing = shown?.project;
  useEffect(() => {
    if (!dialog) return;
    const start = dialog.project?.cwd ?? dialog.cwd ?? hostRoot;
    setName(dialog.project?.label || ''); setCwd(start || hostRoot); setTyped(!!dialog.project); setSure(false); setError('');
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
  return <Dialog open={!!dialog} onOpenChange={(open) => { if (!open) onDone(null); }}>
    <DialogContent className="max-h-[90dvh] overflow-auto sm:max-w-md">
      <DialogHeader><DialogTitle>{editing ? 'Edit project' : 'New project'}</DialogTitle></DialogHeader>
      <form onSubmit={submit}>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="project-folder">Folder</FieldLabel>
            <Input id="project-folder" value={cwd} onChange={(e) => setCwd(e.target.value)} spellCheck={false} required/>
            {dialog && <FolderBrowser hostRoot={hostRoot} folder={cwd} onPick={setCwd}/>}
          </Field>
          <Field><FieldLabel htmlFor="project-name">Name</FieldLabel><Input id="project-name" value={label} onChange={(e) => { setName(e.target.value); setTyped(true); }} maxLength={40} required/></Field>
          <Problem>{error}</Problem>
          {editing && <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => move(-1)} disabled={at <= 0}>Move up</Button>
            <Button type="button" variant="outline" size="sm" onClick={() => move(1)} disabled={at < 0 || at >= projects.length - 1}>Move down</Button>
            <Button type="button" variant="destructive" size="sm" className="ml-auto" onClick={() => (sure ? save(projects.filter((p) => p.id !== editing.id), {}) : setSure(true))}>{sure ? 'Delete? Its sessions stay open' : 'Delete project'}</Button>
          </div>}
          <DialogFooter><Button type="button" variant="outline" onClick={() => onDone(null)}>Cancel</Button><Button type="submit">{editing ? 'Save' : 'Create project'}</Button></DialogFooter>
        </FieldGroup>
      </form>
    </DialogContent>
  </Dialog>;
}
