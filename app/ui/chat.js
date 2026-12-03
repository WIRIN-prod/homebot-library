'use client';

// One conversation with Claude or Codex: an open session, or a past chat you are reading.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { Bot, Check, ChevronLeft, CircleAlert, Code2, Copy, FileText, Files as FilesIcon, History, ListTodo, PanelRight, Pencil, RotateCcw, X } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Attachment, AttachmentContent, AttachmentGroup, AttachmentMedia, AttachmentTitle } from '@/components/ui/attachment';
import { Bubble, BubbleContent } from '@/components/ui/bubble';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { FieldGroup, FieldLegend, FieldSet } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Marker, MarkerContent, MarkerIcon } from '@/components/ui/marker';
import { Message, MessageContent } from '@/components/ui/message';
import { MessageScroller, MessageScrollerButton, MessageScrollerContent, MessageScrollerItem, MessageScrollerProvider, MessageScrollerViewport, useMessageScroller } from '@/components/ui/message-scroller';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Trace, TraceIcon, TraceLine, TraceTitle } from '@/components/ui/trace';
import Composer, { setDraft } from './composer';
import { ChangesSheet, ChatMenu, ContextDialog, McpDialog, RestoreDialog } from './chat-controls';
import SessionPanel from './session-panel';
import { AgentCard, Steps, Thinking, Tool } from './steps';
import FileDrawer from './file-drawer';
import UsageBar from './usage';
import { agentApi, applyEvent, eventsUrl, fileName, libraryPath, linkPaths, linkTarget, PROVIDERS, resetsIn, splitAttached, insideOf, planOf, shortened, stepSummary, tasksOf, transcript } from '../../lib/chat';

const AGENTS = { claude: [Bot, 'text-claude'], codex: [Code2, 'text-codex'] };
// sending always takes you to the bottom, wherever you were reading
function Follow({ when }) {
  const { scrollToEnd } = useMessageScroller();
  useEffect(() => { if (when) scrollToEnd(); }, [when, scrollToEnd]);
  return null;
}
const STARTERS = ['Explain how this project is laid out', 'What changed since the last commit?', 'Look for bugs in this folder', 'Run the tests and fix what fails'];

// a code block with its language and a copy button
function CodeBlock({ children, node, ...props }) {
  const pre = useRef(null);
  const [copied, setCopied] = useState(false);
  const language = /language-([\w+#-]+)/.exec(children?.props?.className || '')?.[1] || 'text';
  const copyIt = () => navigator.clipboard?.writeText(pre.current.textContent).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => {});
  return <div className="code-block">
    <div className="flex items-center justify-between border-b pr-1 pl-3 font-mono text-xs text-muted-foreground"><span>{language}</span>
      <Button variant="ghost" size="icon-xs" onClick={copyIt} aria-label="Copy code" title="Copy code">{copied ? <Check/> : <Copy/>}</Button></div>
    <pre ref={pre} {...props}>{children}</pre>
  </div>;
}

// agent text is untrusted: no raw HTML (react-markdown's default), and images stay links so nothing is fetched by itself
const markdownFor = (link) => ({
  pre: CodeBlock,
  a: ({ href, children }) => {
    const to = link(href || '');
    if (to.url) return <a href={to.url} target="_blank" rel="noopener noreferrer">{children}</a>;
    return to.open ? <button type="button" className="msg-link" onClick={to.open}>{children}</button> : <span>{children}</span>;
  },
  img: ({ src, alt }) => (/^https?:/i.test(src || '') ? <a href={src} target="_blank" rel="noopener noreferrer">image: {alt || src}</a> : <span>image: {alt}</span>),
});

const TRACE = { running: 'running', error: 'error' };
const copy = (text) => navigator.clipboard?.writeText(text).catch(() => {});
function Action({ label, onClick, children }) {
  return <Button variant="ghost" size="icon-xs" className="text-muted-foreground pointer-fine:opacity-0 group-hover/msg:opacity-100 focus-visible:opacity-100" onClick={onClick} aria-label={label} title={label}>{children}</Button>;
}

function Item({ item, cwd, onFile, markdown, onEdit, onRestore, onStopTask }) {
  if (item.kind === 'user') {
    const { text, files } = splitAttached(item.text);
    return <Message className="msg-user group/msg"><MessageContent className="gap-1">
      {files.length > 0 && <AttachmentGroup className="max-w-full">{files.map((f) => <Attachment key={f} size="xs" title={f}><AttachmentMedia><FileText/></AttachmentMedia><AttachmentContent><AttachmentTitle>{fileName(f)}</AttachmentTitle></AttachmentContent></Attachment>)}</AttachmentGroup>}
      <div className="flex w-full gap-2 rounded-md border border-l-2 border-l-primary bg-card px-3 py-2 text-sm leading-6">
        <span className="font-mono font-semibold text-link select-none" aria-hidden="true">❯</span><div className="min-w-0 flex-1 whitespace-pre-wrap wrap-anywhere text-accent-foreground">{text}</div>
      </div>
      <div className="flex justify-end">
        <Action label="Copy message" onClick={() => copy(text)}><Copy/></Action>
        {onEdit && <Action label="Edit and resend (in a fork)" onClick={() => onEdit(item)}><Pencil/></Action>}
        {onRestore && <Action label="Restore files to before this" onClick={() => onRestore(item)}><History/></Action>}
      </div>
    </MessageContent></Message>;
  }
  if (item.kind === 'note') return <Marker className="msg-note font-mono text-xs"><MarkerContent className="whitespace-pre-wrap">{item.text}</MarkerContent></Marker>;
  if (item.kind === 'assistant') return <Message className="msg-agent group/msg"><MessageContent className="gap-1"><Bubble variant="ghost" className="w-full"><BubbleContent className="w-full"><div className="markdown-body"><ReactMarkdown remarkPlugins={[remarkGfm, linkPaths]} rehypePlugins={[rehypeHighlight]} components={markdown}>{item.text}</ReactMarkdown></div></BubbleContent></Bubble><div className="flex"><Action label="Copy reply" onClick={() => copy(item.text)}><Copy/></Action></div></MessageContent></Message>;
  if (item.kind === 'thinking') return <Thinking item={item}/>;
  if (item.kind === 'task') return <Trace className={`msg-task ${item.status}`}>
    <TraceLine status={TRACE[item.status]} className="font-mono text-xs"><TraceIcon className="text-claude"><ListTodo/></TraceIcon><TraceTitle><b className="font-semibold">Task</b> {item.text}{item.output && <span className="text-muted-foreground"> · {item.output}</span>}</TraceTitle></TraceLine>
    {item.status === 'running' && onStopTask && <Button variant="outline" size="xs" className="w-fit" onClick={() => onStopTask(item)}>Stop task</Button>}
  </Trace>;
  return <Tool item={item} cwd={cwd} onFile={onFile}/>;
}

function Ask({ ask, onAnswer }) {
  const [picked, setPicked] = useState({});
  const [other, setOther] = useState({});
  if (ask.kind === 'permission') return <Card size="sm" className="chat-ask border-warning ring-warning" role="group" aria-label={ask.title}>
    <CardHeader><CardTitle>{ask.title}</CardTitle></CardHeader>
    {ask.detail && <CardContent><pre className="max-h-40 overflow-auto rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap">{ask.detail}</pre></CardContent>}
    <CardFooter className="flex-wrap gap-2">
      <Button size="sm" onClick={() => onAnswer({ decision: 'allow' })}>Allow</Button>
      {ask.canAlways && <Button size="sm" variant="outline" onClick={() => onAnswer({ decision: 'always' })}>Always allow</Button>}
      <Button size="sm" variant="ghost" onClick={() => onAnswer({ decision: 'deny' })}>Deny</Button>
    </CardFooter>
  </Card>;
  const answers = Object.fromEntries(ask.questions.map((q) => [q.key, other[q.key]?.trim() ? [other[q.key].trim()] : picked[q.key] || []]));
  return <Card size="sm" className="chat-ask max-h-[50dvh]" role="group" aria-label={ask.title}>
    <CardContent className="min-h-0 overflow-auto">
      <FieldGroup>
        {ask.questions.map((q) => <FieldSet key={q.key}>
          <FieldLegend variant="label">{q.question}</FieldLegend>
          <ToggleGroup orientation="vertical" variant="outline" multiple={q.multiSelect} value={other[q.key]?.trim() ? [] : picked[q.key] || []} className="w-full"
            onValueChange={(value) => { setOther((old) => ({ ...old, [q.key]: '' })); setPicked((old) => ({ ...old, [q.key]: value })); }}>
            {q.options.map((o) => <ToggleGroupItem key={o.label} value={o.label} className="h-auto flex-col items-start gap-0 py-1.5 whitespace-normal"><span>{o.label}</span>{o.description && <span className="text-xs font-normal text-muted-foreground">{o.description}</span>}</ToggleGroupItem>)}
          </ToggleGroup>
          <Input value={other[q.key] || ''} onChange={(e) => setOther((old) => ({ ...old, [q.key]: e.target.value }))} placeholder="Something else…" aria-label={`Your own answer: ${q.question}`}/>
        </FieldSet>)}
      </FieldGroup>
    </CardContent>
    <CardFooter className="gap-2">
      <Button size="sm" disabled={Object.values(answers).some((a) => !a.length)} onClick={() => onAnswer({ decision: 'allow', answers })}>Send answer</Button>
      <Button size="sm" variant="ghost" onClick={() => onAnswer({ decision: 'deny' })}>Skip</Button>
    </CardFooter>
  </Card>;
}

// session: an open one (you can write), or null for a past chat; past: that chat's details when known
// side: a side chat, shown in a sheet over the chat it was forked from
export default function ChatPane({ session, chatId, past, hostRoot, home, onBack, onShowFiles, onReopen, onOpenSession, refresh, nav, side }) {
  const [view, setView] = useState(null);
  const [started, setStarted] = useState('');
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);
  const [sending, setSending] = useState('');
  const [sent, setSent] = useState(0); // counts your messages from this screen
  const [catalog, setCatalog] = useState(null);
  const [catalogRound, setCatalogRound] = useState(0);
  const [panel, setPanel] = useState('');
  const [restoring, setRestoring] = useState(null);
  const [sideChat, setSideChat] = useState(null);
  const [restore, setRestore] = useState(null);
  const [thinking, setThinking] = useState(true);
  const [percent, setPercent] = useState(null);
  const [restarting, setRestarting] = useState(false);
  const [aside, setAside] = useState(false); // the session panel
  const [roomy, setRoomy] = useState(true);
  const [round, setRound] = useState(0);
  const [notice, setNotice] = useState('');
  // settings are shown as soon as they are picked; the session list catches up
  const [picked, setPicked] = useState({});
  const current = session && { ...session, ...picked };
  const id = session?.chat || started || chatId || '';
  const provider = session?.provider || id.split(':')[0];
  const cwd = session?.cwd || past?.cwd || '';

  useEffect(() => {
    if (!id) return;
    const source = new EventSource(eventsUrl(id));
    source.onmessage = (m) => { setOffline(false); setSending(''); setView((old) => applyEvent(old, JSON.parse(m.data))); };
    source.onerror = () => setOffline(true); // it retries by itself, and a fresh snapshot follows
    return () => source.close();
  }, [id]);
  useEffect(() => { refresh(); }, [view?.state, view?.asks.length, refresh]); // the sidebar says the same as the chat, at once
  useEffect(() => { try { setThinking(localStorage.getItem('homebot-thinking') !== 'off'); } catch {} }, []);
  const hasSession = !!session;
  useEffect(() => {
    if (!hasSession || !cwd) return;
    let stale = false;
    agentApi(`catalog?provider=${provider}&cwd=${encodeURIComponent(cwd)}`).then((c) => { if (!stale) setCatalog(c); }, () => {});
    return () => { stale = true; };
  }, [hasSession, provider, cwd, catalogRound]);
  // after a reply, how full the context is
  const was = useRef('');
  useEffect(() => {
    const finished = was.current === 'working' && view?.state === 'idle';
    was.current = view?.state || '';
    if (finished) setRound((n) => n + 1);
    if (finished && hasSession && id) agentApi(`chats/${id}/control`, { action: 'context' }).then((d) => setPercent(d.result?.percent ?? null), () => {});
  }, [view?.state, hasSession, id]);

  const act = async (path, body) => {
    setError('');
    try { return (await agentApi(path, body)) || true; } catch (e) { setError(e.message); return false; }
  };
  const working = !!sending || view?.state === 'working' || !!view?.asks.length || restarting;
  const stop = async () => {
    if (!id) return;
    const result = await act(`chats/${id}/stop`, {});
    if (result?.queued?.length) setRestore({ messages: result.queued.map((q) => q.text) }); // back into the box
  };
  async function send({ text, files }) {
    const shown = files.length ? `${text}\n\nAttached files:\n${files.join('\n')}` : text;
    if (!working) setSending(shown);
    setSent((n) => n + 1);
    const sent = await act(`sessions/${session.id}/send`, { text, files });
    if (!sent) { setSending(''); return false; }
    setStarted(sent.chat);
    if (view) setSending(''); // already listening: the message arrives as an event
    refresh();
    return true;
  }
  const change = async (fields) => {
    setPicked((old) => ({ ...old, ...fields }));
    if (await act(`sessions/${session.id}`, fields)) refresh(); else setPicked({});
  };
  const [peek, setPeek] = useState(null); // the file in the drawer
  const openFile = (file) => { const rel = libraryPath(hostRoot, file, cwd); return rel && (() => setPeek(rel)); };
  async function fork(item) {
    const result = await act(`sessions/${session.id}/fork`, item ? { before: item.id } : {});
    if (!result) return;
    if (item) setDraft(result.session.id, item.text);
    await onOpenSession(result.session.id);
  }
  async function openSide() {
    const result = await act(`sessions/${session.id}/fork`, { side: true });
    if (result) setSideChat(result.session);
  }
  function closeSide() {
    act(`sessions/${sideChat.id}/close`, {});
    setSideChat(null);
  }
  async function restart() {
    setRestarting(true);
    if (await act(`chats/${id}/restart`, {})) setCatalogRound((n) => n + 1);
    setRestarting(false);
  }
  const resume = async (action) => { if (await act(`sessions/${session.id}/resume`, { action })) refresh(); };
  // the panel stays beside the chat where there is room, and is a sheet where there is not
  useEffect(() => {
    const wide = matchMedia('(min-width: 1100px)');
    const sync = () => setRoomy(wide.matches);
    sync();
    try { if (wide.matches && localStorage.getItem('homebot-panel') === 'on') setAside(true); } catch {}
    wide.addEventListener('change', sync);
    return () => wide.removeEventListener('change', sync);
  }, []);
  const showPanel = (on) => { setAside(on); try { localStorage.setItem('homebot-panel', on ? 'on' : 'off'); } catch {} };
  async function reloadSkills() {
    setNotice('');
    if (await act(`chats/${id}/control`, { action: 'reload' })) { setCatalogRound((n) => n + 1); setNotice('Skills and plugins reloaded.'); setTimeout(() => setNotice(''), 4000); }
  }
  const showThinking = (on) => { setThinking(on); try { localStorage.setItem('homebot-thinking', on ? 'on' : 'off'); } catch {} };
  const editable = session && !side && !working;

  const [AgentIcon, agentTone] = AGENTS[provider] || AGENTS.claude;
  const rows = view ? transcript(view.items, thinking) : [];
  const links = useRef(null);
  links.current = (href) => {
    const { url, file } = linkTarget(hostRoot, href, cwd, home);
    return file ? { open: () => setPeek(file) } : { url };
  };
  const markdown = useMemo(() => markdownFor((href) => links.current(href)), []);

  const items = view?.items || [];
  const inside = insideOf(items);
  const tasks = tasksOf(items);
  const running = tasks.filter((t) => t.status === 'running').length;
  const canStop = session && provider === 'claude';
  const stopTask = (task) => act(`chats/${id}/control`, { action: 'stopTask', args: { task } });
  const draw = (item) => item.agent
    ? <AgentCard item={item} inside={inside.get(item.id) || []} draw={draw} onStop={canStop ? stopTask : null}/>
    : <Item item={item} cwd={cwd} onFile={openFile} markdown={markdown}
      onEdit={editable ? fork : null} onRestore={editable && provider === 'claude' ? setRestoring : null}
      onStopTask={canStop ? (t) => stopTask(t.task) : null}/>;
  const sessionPanel = (onClose) => <SessionPanel chatId={id} live={!!session} cwd={cwd} round={round} tasks={tasks} plan={planOf(items)} drawTask={draw} onClose={onClose}
    onReview={() => setPanel('changes')} onCompact={() => act(`chats/${id}/control`, { action: 'compact' })}/>;

  return <section className={`${side ? 'side-chat' : 'chat-pane'} flex size-full min-h-0 min-w-0 flex-col bg-background`} aria-label={side ? 'Side chat' : 'Chat'}>
    {!side && <header className="flex h-12 shrink-0 items-center gap-2 border-b px-2">
      {nav}
      <Button variant="ghost" size="icon-sm" onClick={onBack} aria-label="Back to files"><ChevronLeft/></Button>
      <AgentIcon className={`size-4 shrink-0 ${agentTone}`} aria-hidden="true"/>
      <div className="min-w-0 flex-1 truncate text-sm font-medium">{session?.name || past?.title || 'Past chat'}</div>
      {onShowFiles && <Button variant="ghost" size="icon-sm" onClick={onShowFiles} aria-label="Show files" title="Show files beside the chat"><FilesIcon/></Button>}
      <Button variant={aside ? 'secondary' : 'ghost'} size="icon-sm" onClick={() => showPanel(!aside)} aria-pressed={aside} aria-label="Session panel" title="Tasks, plan, changes and context"><PanelRight/></Button>
      {session && <ChatMenu provider={provider} started={!!id} thinking={thinking} onThinking={showThinking} onOpen={setPanel} onFork={() => fork()} onSide={openSide} onReload={reloadSkills} onRestart={restart}/>}
    </header>}
    {offline && <Marker variant="separator" className="px-4 py-1" role="status"><MarkerContent>Reconnecting…</MarkerContent></Marker>}
    <div className="flex min-h-0 flex-1">
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
    <div className="relative flex min-h-0 flex-1 flex-col">
    {!side && provider && <UsageBar provider={provider} turn={view?.state === 'idle'}/>}
    <MessageScrollerProvider autoScroll defaultScrollPosition="end">
      <Follow when={sent}/>
      <MessageScroller className="min-h-0 flex-1">
        <MessageScrollerViewport>
          <MessageScrollerContent className="mx-auto w-full max-w-[calc(50%+24rem)] p-4">
            {id && !view && !sending && <div className="flex flex-col gap-3"><Skeleton className="h-10 w-2/3"/><Skeleton className="h-24 w-full"/></div>}
            {!id && !sending && <Empty className="chat-empty">
              <EmptyHeader><EmptyMedia variant="icon"><AgentIcon className={agentTone}/></EmptyMedia><EmptyTitle className="wrap-anywhere">{PROVIDERS[provider]} is ready in <span className="font-mono text-link">{libraryPath(hostRoot, cwd) || cwd}</span></EmptyTitle></EmptyHeader>
              {session && !side && <EmptyContent className="gap-1.5">{STARTERS.map((text) => <Button key={text} variant="outline" size="sm" className="starter h-auto w-full justify-start py-2 text-left font-mono text-xs whitespace-normal" onClick={() => setRestore({ messages: [text] })}><span className="text-link" aria-hidden="true">❯</span>{text}</Button>)}</EmptyContent>}
            </Empty>}
            {rows.map((row, at) => <MessageScrollerItem key={row.id} messageId={row.id}>
              {row.reply && <div className={`msg-who mb-2 flex items-center gap-1.5 font-mono text-xs font-semibold ${agentTone}`}><AgentIcon className="size-3.5" aria-hidden="true"/>{PROVIDERS[provider]}</div>}
              {row.steps ? <Steps items={row.steps} live={working && at === rows.length - 1} summary={stepSummary(row.steps)}>{row.steps.map((item) => <div key={item.id}>{draw(item)}</div>)}</Steps> : draw(row.item)}
            </MessageScrollerItem>)}
            {sending && <MessageScrollerItem key="sending" messageId="sending"><Item item={{ kind: 'user', text: sending }}/></MessageScrollerItem>}
            {(sending || view?.state === 'working') && !view?.asks.length && <Marker className="msg-working" role="status"><MarkerIcon><Spinner/></MarkerIcon><MarkerContent className="shimmer">Working</MarkerContent></Marker>}
            {restarting && <Marker role="status"><MarkerIcon><Spinner/></MarkerIcon><MarkerContent className="shimmer">Restarting</MarkerContent></Marker>}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton/>
      </MessageScroller>
    </MessageScrollerProvider>
    </div>
    <div className="mx-auto flex w-full max-w-[calc(50%+24rem)] shrink-0 flex-col gap-2 p-3 pt-0">
      {view?.asks.map((ask) => <Ask key={ask.id} ask={ask} onAnswer={(reply) => act(`chats/${id}/answer`, { askId: ask.id, ...reply })}/>)}
      {session?.resume && <Alert className="chat-resume flex flex-wrap items-center gap-2">
        <AlertDescription className="min-w-48 flex-1">Usage limit reached. This chat continues by itself in {resetsIn(session.resume.at, Date.now())}, at {new Date(session.resume.at).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}.</AlertDescription>
        <div className="flex gap-2">
          <Button size="sm" onClick={() => resume('now')}>Continue now</Button>
          <Button size="sm" variant="outline" onClick={() => resume('cancel')}>Don’t continue</Button>
        </div>
      </Alert>}
      {notice && <Marker className="font-mono text-xs" role="status"><MarkerContent>{notice}</MarkerContent></Marker>}
      {error && <Alert variant="destructive" className="chat-error"><AlertDescription>{error}</AlertDescription></Alert>}
      {view?.queue?.map((q) => <div key={q.id} className="queued flex items-center gap-2 rounded-lg border border-dashed px-3 py-1 text-sm">
        <span className="shrink-0 text-xs text-muted-foreground">Next</span><span className="min-w-0 flex-1 truncate">{splitAttached(q.text).text}</span>
        <Button variant="ghost" size="icon-xs" onClick={() => act(`chats/${id}/unqueue`, { queueId: q.id })} aria-label="Remove queued message"><X/></Button>
      </div>)}
      {session ? <Composer session={current} provider={provider} cwd={cwd} catalog={catalog} busy={working} canStop={!!id && !restarting} restore={restore}
          onSend={send} onStop={stop} onChange={change}
          extra={{ side }}/>
        : <Button variant="outline" className="self-center" onClick={onReopen}><RotateCcw data-icon="inline-start"/>Reopen as session</Button>}
    </div>
    </div>
    {!side && aside && roomy && <aside className="flex w-80 min-h-0 shrink-0 flex-col border-l bg-sidebar" aria-label="Session">{sessionPanel(null)}</aside>}
    </div>
    {!side && !roomy && <Sheet open={aside} onOpenChange={(next) => !next && showPanel(false)}>
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader><SheetTitle>Session</SheetTitle><SheetDescription>Tasks, plan, changes and context.</SheetDescription></SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col">{aside && sessionPanel(null)}</div>
      </SheetContent>
    </Sheet>}
    {!side && <footer className="status-bar flex h-6 shrink-0 items-center gap-3 bg-statusbar px-3 font-mono text-[0.6875rem] text-white">
      <span className="flex shrink-0 items-center gap-1.5 font-semibold" role="status">{view?.asks.length ? <CircleAlert className="size-3"/> : working ? <Spinner className="size-3"/> : <Check className="size-3"/>}{view?.asks.length ? 'needs you' : working ? 'working' : session ? 'ready' : 'past chat'}</span>
      <span className="min-w-0 flex-1 truncate" title={cwd}>{shortened(cwd, '')}</span>
      {running > 0 && <button type="button" className="tasks-running shrink-0 cursor-pointer hover:underline" onClick={() => showPanel(true)}>{running} {running === 1 ? 'task' : 'tasks'} running</button>}
      {percent !== null && <button type="button" className="context-meter shrink-0 cursor-pointer hover:underline" onClick={() => setPanel('context')} aria-label={`Context ${percent}% used`}>context {percent}%</button>}
      <span className="shrink-0">{PROVIDERS[provider]}</span>
    </footer>}
    <FileDrawer target={peek} onClose={() => setPeek(null)}/>
    {session && !side && <>
      <ContextDialog chatId={id} open={panel === 'context'} onClose={() => setPanel('')}/>
      <McpDialog chatId={id} open={panel === 'mcp'} onClose={() => setPanel('')} onRestart={restart}/>
      <ChangesSheet cwd={cwd} open={panel === 'changes'} onClose={() => setPanel('')}/>
      <RestoreDialog chatId={id} item={restoring} onClose={() => setRestoring(null)}/>
      <Sheet open={!!sideChat} onOpenChange={(next) => !next && closeSide()}>
        <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-xl">
          <SheetHeader><SheetTitle>Side chat</SheetTitle><SheetDescription>Knows this conversation. Nothing here is added to it.</SheetDescription></SheetHeader>
          <div className="min-h-0 flex-1">{sideChat && <ChatPane key={sideChat.id} side session={sideChat} hostRoot={hostRoot} home={home} refresh={refresh}/>}</div>
        </SheetContent>
      </Sheet>
    </>}
  </section>;
}
