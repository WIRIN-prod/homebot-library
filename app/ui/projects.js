'use client';

// The Chats and History lists, and the dialogs for sessions and projects (a project is a folder you browse and start sessions in).
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp, Asterisk, ChevronRight, Code2, Folder, FolderPlus, MoreHorizontal, Plus, SquareTerminal } from 'lucide-react';
import { cn } from 'cn';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarMenuSkeleton } from '@/components/ui/sidebar';
import SessionRow, { WaitingRow } from './session-row';
import { Problem, ProjectSelect, useLast } from './forms';
import { agentApi, ago, newProject, PROVIDERS, relOf } from '../../lib/chat';
import { hostPath } from '../../lib/terminal/api';
import { SessionList, terminalState } from './sessions';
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

const folderName = (p) => p.split('/').filter(Boolean).pop() || '/';

export const AGENT_ICON = { claude: Asterisk, codex: Code2 };
const TONES = { claude: 'text-claude!', codex: 'text-codex!' };

// what a waiting agent is asking, in words
function wants(ask, who) {
  if (!ask) return `${who} needs you`;
  if (ask.kind === 'question') return `${who} has a question`;
  if (ask.title === 'Allow Bash?' || ask.title === 'Run this command?') return `${who} wants to run a command`;
  if (ask.title === 'Change these files?') return `${who} wants to change files`;
  const tool = /^Allow (.+)\?$/.exec(ask.title)?.[1];
  return tool ? `${who} wants to use ${tool}` : `${who} asks: ${ask.title}`;
}

function Waiting({ session: s, onOpen, onEdit, onAnswer }) {
  const [sent, setSent] = useState('');
  const { ask } = s;
  const answerable = ask?.kind === 'permission' && !ask.long;
  const answer = async (decision) => {
    setSent(ask.id);
    if (!await onAnswer(s, ask.id, decision)) setSent('');
  };
  return <WaitingRow className="chat-row" name={s.name} title={s.cwd} icon={AGENT_ICON[s.provider]} tone={TONES[s.provider]} onOpen={() => onOpen(s.id)}
    onRename={() => onEdit({ type: 'edit', session: s })} onClose={() => onEdit({ type: 'close', session: s })}
    says={<><span className="sr-only">needs you: </span>{wants(ask, PROVIDERS[s.provider])}</>}
    command={ask?.kind === 'question' ? s.line : ask?.detail}>
    {answerable && <>
      <Button size="sm" disabled={sent === ask.id} onClick={() => answer('allow')}>Allow</Button>
      <Button size="sm" variant="outline" disabled={sent === ask.id} onClick={() => answer('deny')}>Deny</Button>
    </>}
    <Button size="sm" variant={answerable ? 'ghost' : 'outline'} onClick={() => onOpen(s.id)}>Open chat</Button>
  </WaitingRow>;
}

function ChatRows({ sessions, active, now, onOpen, onEdit }) {
  return sessions.map((s) => <SessionRow key={s.id} className="chat-row" name={s.name} title={s.cwd} active={active === s.id} icon={AGENT_ICON[s.provider]} tone={TONES[s.provider]}
    state={s.state === 'working' ? 'running' : s.state === 'done' ? 'finished' : ''} says={`${PROVIDERS[s.provider]} ${s.state === 'working' ? 'working' : s.state === 'done' ? 'done' : 'idle'}:`} time={ago(s.updated, now)}
    onOpen={() => onOpen(s.id)} onRename={() => onEdit({ type: 'edit', session: s })} onClose={() => onEdit({ type: 'close', session: s })}>
    {s.line || (s.state === 'working' ? 'Working' : PROVIDERS[s.provider])}
  </SessionRow>);
}

function Group({ label, children, className }) {
  return <SidebarGroup className="px-0 py-1">
    <SidebarGroupLabel className="px-3.5 font-semibold">{label}</SidebarGroupLabel>
    <SidebarGroupContent><SidebarMenu className={className}>{children}</SidebarMenu></SidebarGroupContent>
  </SidebarGroup>;
}

// open sessions by what they need from you, then the projects they live in
export function ChatList({ workspace, terminals, notify, activeChat, activeTerm, folder, onFolder, onStart, onTerminal, onOpenChat, onEditChat, onOpenTerm, onGo, onEditTerm, onEditProject, onAnswer }) {
  const { projects, loaded, error } = workspace;
  const sessions = workspace.sessions.filter((s) => !s.side); // side chats live in their own sheet
  const [rest, setRest] = useState(false);
  const now = Date.now(); // the list is polled, so this keeps up
  const groups = { needs: { chats: [], shells: [] }, working: { chats: [], shells: [] }, quiet: { chats: [], shells: [] } };
  for (const s of sessions) groups[s.state === 'needs' ? 'needs' : s.state === 'working' ? 'working' : 'quiet'].chats.push(s);
  for (const s of terminals.sessions) groups[terminalState(s).group].shells.push(s);

  const rows = ({ chats, shells }) => <>
    <ChatRows sessions={chats} active={activeChat} now={now} onOpen={onOpenChat} onEdit={onEditChat}/>
    <SessionList sessions={shells} active={activeTerm} onOpen={onOpenTerm} onGo={onGo}
      onRename={(s) => onEditTerm({ type: 'rename', name: s.name, project: s.project })} onClose={(s) => onEditTerm({ type: 'close', name: s.name })}/>
  </>;
  const filled = (g) => g.chats.length + g.shells.length > 0;

  const open = (p) => sessions.filter((s) => s.project === p.id).length + terminals.sessions.filter((s) => s.project === p.id).length;
  const used = projects.filter((p) => open(p) || (p.cwd && p.cwd === folder));
  const unused = projects.filter((p) => !used.includes(p));
  const row = (p) => <SidebarMenuItem key={p.id} className="project group/row flex items-center gap-1 pr-2" data-project={p.id}>
    <SidebarMenuButton className="project-name min-w-0 flex-1 rounded-none pl-3.5" isActive={!!p.cwd && folder === p.cwd} onClick={() => p.cwd && onFolder(p.cwd)} title={p.cwd || p.label}><span>{p.label}</span></SidebarMenuButton>
    {open(p) > 0 && <span className="shrink-0 text-xs text-muted-foreground">{open(p)} open</span>}
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-xs"/>} aria-label={`New in ${p.label}`}><Plus/></DropdownMenuTrigger>
      <DropdownMenuContent className="w-40">
        <DropdownMenuGroup>
          {Object.entries(PROVIDERS).map(([key, name]) => { const Icon = AGENT_ICON[key]; return <DropdownMenuItem key={key} onClick={() => onStart(key, p)}><Icon/>{name}</DropdownMenuItem>; })}
          <DropdownMenuItem onClick={() => onTerminal(p)}><SquareTerminal/>Terminal</DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
    <Button variant="ghost" size="icon-xs" onClick={() => onEditProject({ project: p })} aria-label={`Edit ${p.label}`}><MoreHorizontal/></Button>
  </SidebarMenuItem>;

  return <>
    {error && <Alert variant="destructive" className="mx-2.5 w-auto"><AlertDescription>{error}</AlertDescription></Alert>}
    {terminals.error && <Alert role="status" className="mx-2.5 w-auto"><AlertDescription>{terminals.error}</AlertDescription></Alert>}
    {notify.canAllow && <Button variant="secondary" size="sm" className="mx-2.5" onClick={notify.allow}>Also notify me outside this tab</Button>}
    {!loaded && !error && <SidebarMenu><SidebarMenuSkeleton/><SidebarMenuSkeleton/></SidebarMenu>}
    {filled(groups.needs) && <Group label="Waiting for you" className="gap-2">
      {groups.needs.chats.map((s) => <Waiting key={s.id} session={s} onOpen={onOpenChat} onEdit={onEditChat} onAnswer={onAnswer}/>)}
      {rows({ chats: [], shells: groups.needs.shells })}
    </Group>}
    {filled(groups.working) && <Group label="Working">{rows(groups.working)}</Group>}
    {filled(groups.quiet) && <Group label="Quiet">{rows(groups.quiet)}</Group>}
    <Group label="Projects">
      {used.map(row)}
      {rest && unused.map(row)}
      {unused.length > 0 && <SidebarMenuItem>
        <SidebarMenuButton className="more-projects rounded-none pl-3.5 text-muted-foreground" aria-expanded={rest} onClick={() => setRest(!rest)}>
          <span>{unused.length} {used.length ? 'more ' : ''}with nothing open</span><ChevronRight className={cn('ml-auto', rest && 'rotate-90')}/>
        </SidebarMenuButton>
      </SidebarMenuItem>}
      <SidebarMenuItem><SidebarMenuButton className="rounded-none pl-3.5 text-muted-foreground" onClick={() => onEditProject({ cwd: folder })}><FolderPlus/><span>New project</span></SidebarMenuButton></SidebarMenuItem>
    </Group>
  </>;
}

export function PastChats({ openChats, active, onOpen }) {
  const [chats, setChats] = useState(null);
  const [filter, setFilter] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    const load = () => agentApi('chats').then((d) => { setChats(d.chats); setError(d.errors.join('. ')); }, (e) => setError(e.message));
    load();
    const timer = setInterval(() => { if (!document.hidden) load(); }, 15000);
    return () => clearInterval(timer);
  }, []);
  const want = filter.trim().toLowerCase();
  const list = (chats || []).filter((c) => !openChats.has(c.id) && (!want || `${c.title} ${c.cwd} ${PROVIDERS[c.provider]}`.toLowerCase().includes(want)));
  return <SidebarGroup className="gap-1 px-0">
    <div className="px-2.5"><Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find a past chat…" aria-label="Find a past chat"/></div>
    {error && <Alert variant="destructive" className="mx-2.5 w-auto"><AlertDescription>{error}</AlertDescription></Alert>}
    <SidebarMenu>
      {!chats && !error && <><SidebarMenuSkeleton/><SidebarMenuSkeleton/></>}
      {list.slice(0, 40).map((c) => { const Icon = AGENT_ICON[c.provider]; return <SidebarMenuItem key={c.id}>
        <SidebarMenuButton className="past-row h-auto items-start gap-3 rounded-none px-3.5 py-2" isActive={active === c.id} onClick={() => onOpen(c.id)} title={c.cwd}>
          <Icon className={cn('mt-0.5', TONES[c.provider])} aria-label={PROVIDERS[c.provider]}/>
          <div className="min-w-0"><div className="truncate font-semibold">{c.title}</div><div className="truncate text-xs text-muted-foreground">{folderName(c.cwd)}</div></div>
        </SidebarMenuButton>
      </SidebarMenuItem>; })}
    </SidebarMenu>
    {list.length > 40 && <p className="px-3.5 text-xs text-muted-foreground">{list.length - 40} more. Type to narrow them down.</p>}
  </SidebarGroup>;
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
