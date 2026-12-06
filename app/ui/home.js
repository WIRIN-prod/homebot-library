'use client';

// The first screen: what is waiting for you, what is running, your projects, recent chats and what is left of your plans.
import { useEffect, useState } from 'react';
import { Folder, Plus } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { Progress, ProgressLabel } from '@/components/ui/progress';
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarMenuSkeleton } from '@/components/ui/sidebar';
import { PrLink, useGit, usePr } from './git-bar';
import { AGENT_ICON, ChatRows, Waiting } from './projects';
import { Problem } from './forms';
import { SessionList, terminalState } from './sessions';
import { useUsage, windowsOf } from './usage';
import { agentApi, ago, PROVIDERS, resetsIn } from '../../lib/chat';

const Section = ({ title, className, empty, children }) => <section className={cn('flex flex-col gap-1', className)} aria-label={title}>
  <h2 className="px-3.5 text-sm font-semibold text-muted-foreground">{title}</h2>
  {empty ? <p className="px-3.5 text-sm text-muted-foreground">{empty}</p> : children}
</section>;

function Project({ project, onStart, onFiles }) {
  const { info, error } = useGit(project.cwd);
  const pr = usePr(project.cwd, info);
  return <SidebarMenuItem className="home-project flex flex-wrap items-center gap-x-2 pr-2">
    <SidebarMenuButton className="h-auto min-w-0 flex-1 basis-64 items-start gap-3 rounded-none px-3.5 py-2" onClick={() => onStart(project.id)} title={`New chat in ${project.cwd}`}>
      <Folder className="mt-0.5"/>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{project.label}</span>
        <span className="flex gap-3 text-xs text-muted-foreground">
          {error ? <span className="truncate">{error}</span>
            : info === undefined ? <span>Reading git…</span>
              : !info?.repo ? <span className="truncate">{project.cwd}</span>
                : <><span className="min-w-0 truncate font-mono">{info.branch}</span><span className={cn('shrink-0', info.dirty && 'text-warning')}>{info.dirty ? `${info.dirty} uncommitted` : 'Nothing uncommitted'}</span></>}
        </span>
      </span>
    </SidebarMenuButton>
    {info?.repo && <span className="ml-auto text-xs text-muted-foreground"><PrLink info={info} pr={pr}/></span>}
    <Button variant="ghost" size="sm" onClick={() => onFiles(project.cwd)} aria-label={`Files in ${project.label}`}>Files</Button>
  </SidebarMenuItem>;
}

function Usage({ provider }) {
  const { got, now } = useUsage(provider);
  const windows = got ? windowsOf(got, now) : [];
  return <div className="home-usage flex flex-col gap-2">
    <h3 className="text-sm font-semibold">{PROVIDERS[provider]}</h3>
    {!got ? <p className="text-sm text-muted-foreground">Reading…</p>
      : got.error ? <p className="text-sm text-muted-foreground wrap-anywhere">{got.error}</p>
        : !windows.length ? <p className="text-sm text-muted-foreground">This account reports no limits.</p>
          : windows.map((w) => <Progress key={w.label} value={w.left} className={cn('gap-1.5', w.left <= 20 ? '**:data-[slot=progress-indicator]:bg-destructive' : '**:data-[slot=progress-indicator]:bg-sidebar-primary')}>
            <ProgressLabel className="text-xs font-normal">{w.label}</ProgressLabel>
            <span className="ml-auto text-xs text-muted-foreground tabular-nums">{w.left}% left{w.resets > now && `, resets in ${resetsIn(w.resets, now)}`}</span>
          </Progress>)}
  </div>;
}

export default function Home({ workspace, terminals, nav, onNewChat, onFiles, onOpenChat, onReopen, onEditChat, onOpenTerm, onGo, onEditTerm, onAnswer }) {
  const { projects, loaded } = workspace;
  const sessions = workspace.sessions.filter((s) => !s.side);
  const [past, setPast] = useState(null);
  const [failed, setFailed] = useState('');
  useEffect(() => { agentApi('chats').then((d) => setPast(d.chats), (e) => { setPast([]); setFailed(e.message); }); }, [workspace.sessions.length]);
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(timer); }, []);

  const by = (state) => sessions.filter((s) => s.state === state);
  const waiting = by('needs'), running = by('working');
  const shells = (group) => terminals.sessions.filter((s) => terminalState(s).group === group);
  const asking = shells('needs'), busy = shells('working');
  const terminalList = (list) => <SessionList sessions={list} onOpen={onOpenTerm} onGo={onGo}
    onRename={(s) => onEditTerm({ type: 'rename', name: s.name, project: s.project })} onClose={(s) => onEditTerm({ type: 'close', name: s.name })}/>;
  // open and quiet ones first, then closed ones, newest first
  const open = new Set(workspace.sessions.map((s) => s.chat));
  const quiet = sessions.filter((s) => s.state !== 'needs' && s.state !== 'working').sort((a, b) => b.updated - a.updated).slice(0, 5);
  const closed = (past || []).filter((c) => !open.has(c.id)).slice(0, 5 - quiet.length);
  const folders = projects.filter((p) => p.cwd);

  return <section className="home flex size-full min-h-0 min-w-0 flex-col bg-background" aria-label="Home">
    <header className="flex min-h-12 shrink-0 items-center gap-2 border-b py-1.5 pr-2 pl-3">
      {nav}
      <h1 className="flex-1 text-base font-bold">Home</h1>
      <Button size="sm" onClick={() => onNewChat()}><Plus data-icon="inline-start"/>New chat</Button>
    </header>
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 py-4">
        <Problem>{workspace.error || failed}</Problem>
        <Section className="home-waiting" title="Waiting for you" empty={loaded && !waiting.length && !asking.length && 'Nothing is waiting for you.'}>
          <SidebarMenu className="gap-2">
            {!loaded && <SidebarMenuSkeleton/>}
            {waiting.map((s) => <Waiting key={s.id} session={s} onOpen={onOpenChat} onEdit={onEditChat} onAnswer={onAnswer}/>)}
            {asking.length > 0 && terminalList(asking)}
          </SidebarMenu>
        </Section>
        <Section className="home-running" title="Running now" empty={loaded && !running.length && !busy.length && 'Nothing is running.'}>
          <SidebarMenu>
            {!loaded && <SidebarMenuSkeleton/>}
            <ChatRows sessions={running} now={now} onOpen={onOpenChat} onEdit={onEditChat}/>
            {busy.length > 0 && terminalList(busy)}
          </SidebarMenu>
        </Section>
        <Section className="home-projects" title="Projects" empty={loaded && !folders.length && 'No projects yet. Open a folder under Files and choose Add project.'}>
          <SidebarMenu>
            {!loaded && <SidebarMenuSkeleton/>}
            {folders.map((p) => <Project key={p.id} project={p} onStart={onNewChat} onFiles={onFiles}/>)}
          </SidebarMenu>
        </Section>
        <Section className="home-recent" title="Recent chats" empty={loaded && past && !quiet.length && !closed.length && 'No chats yet.'}>
          <SidebarMenu>
            {(!loaded || !past) && <SidebarMenuSkeleton/>}
            <ChatRows sessions={quiet} now={now} onOpen={onOpenChat} onEdit={onEditChat}/>
            {closed.map((c) => { const Icon = AGENT_ICON[c.provider]; return <SidebarMenuItem key={c.id}>
              <SidebarMenuButton className="closed-row gap-3 rounded-none px-3.5" onClick={() => (c.archived ? onReopen(c.id, true) : onReopen(c.id))} title={c.cwd}>
                <Icon className="opacity-60" aria-label={PROVIDERS[c.provider]}/><span className="min-w-0 flex-1 truncate">{c.title}</span><span className="shrink-0 text-xs text-muted-foreground">{ago(c.updated, now)}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>; })}
          </SidebarMenu>
        </Section>
        <Section title="Usage left">
          <div className="grid gap-6 px-3.5 sm:grid-cols-2">{Object.keys(PROVIDERS).map((p) => <Usage key={p} provider={p}/>)}</div>
        </Section>
      </div>
    </div>
  </section>;
}
