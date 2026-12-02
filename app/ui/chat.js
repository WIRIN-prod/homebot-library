'use client';

// One conversation with Claude or Codex: an open session, or a past chat you are reading.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { Brain, ChevronLeft, Copy, FileText, Files as FilesIcon, History, ListTodo, MessageSquare, Pencil, RotateCcw, Terminal, X } from 'lucide-react';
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
import { MessageScroller, MessageScrollerButton, MessageScrollerContent, MessageScrollerItem, MessageScrollerProvider, MessageScrollerViewport } from '@/components/ui/message-scroller';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Trace, TraceCollapsible, TraceCollapsibleContent, TraceCollapsibleTrigger, TraceIcon, TraceLine, TraceTitle } from '@/components/ui/trace';
import Composer, { setDraft } from './composer';
import { ChangesSheet, ChatMenu, ContextDialog, Diff, McpDialog, RestoreDialog } from './chat-controls';
import { agentApi, applyEvent, eventsUrl, fileName, libraryPath, linkTarget, PROVIDERS, splitAttached } from '../../lib/chat';

const folderName = (p) => p.split('/').filter(Boolean).pop() || p;

// agent text is untrusted: no raw HTML (react-markdown's default), and images stay links so nothing is fetched by itself
const markdownFor = (link) => ({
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

function Item({ item, onFile, markdown, thinking, onEdit, onRestore, onStopTask }) {
  if (item.kind === 'user') {
    const { text, files } = splitAttached(item.text);
    return <Message align="end" className="msg-user group/msg"><MessageContent className="items-end gap-1">
      {files.length > 0 && <AttachmentGroup className="max-w-full">{files.map((f) => <Attachment key={f} size="xs" title={f}><AttachmentMedia><FileText/></AttachmentMedia><AttachmentContent><AttachmentTitle>{fileName(f)}</AttachmentTitle></AttachmentContent></Attachment>)}</AttachmentGroup>}
      <Bubble variant="secondary" align="end"><BubbleContent className="whitespace-pre-wrap">{text}</BubbleContent></Bubble>
      <div className="flex">
        <Action label="Copy message" onClick={() => copy(text)}><Copy/></Action>
        {onEdit && <Action label="Edit and resend (in a fork)" onClick={() => onEdit(item)}><Pencil/></Action>}
        {onRestore && <Action label="Restore files to before this" onClick={() => onRestore(item)}><History/></Action>}
      </div>
    </MessageContent></Message>;
  }
  if (item.kind === 'note') return <Marker className="msg-note"><MarkerContent className="whitespace-pre-wrap">{item.text}</MarkerContent></Marker>;
  if (item.kind === 'assistant') return item.text ? <Message className="msg-agent group/msg"><MessageContent className="gap-1"><Bubble variant="ghost"><BubbleContent><div className="markdown-body"><ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]} components={markdown}>{item.text}</ReactMarkdown></div></BubbleContent></Bubble><div className="flex"><Action label="Copy reply" onClick={() => copy(item.text)}><Copy/></Action></div></MessageContent></Message> : null;
  if (item.kind === 'thinking') return thinking ? <Trace className="msg-thinking"><TraceCollapsible>
    <TraceCollapsibleTrigger><TraceLine><TraceIcon><Brain/></TraceIcon><TraceTitle>Thinking</TraceTitle></TraceLine></TraceCollapsibleTrigger>
    <TraceCollapsibleContent><p className="text-sm whitespace-pre-wrap text-muted-foreground">{item.text}</p></TraceCollapsibleContent>
  </TraceCollapsible></Trace> : null;
  if (item.kind === 'task') return <Trace className={`msg-task ${item.status}`}>
    <TraceLine status={TRACE[item.status]}><TraceIcon><ListTodo/></TraceIcon><TraceTitle><b className="font-medium">Task</b> {item.text}{item.output && <span className="text-muted-foreground"> · {item.output}</span>}</TraceTitle></TraceLine>
    {item.status === 'running' && onStopTask && <Button variant="outline" size="xs" className="w-fit" onClick={() => onStopTask(item)}>Stop task</Button>}
  </Trace>;
  return <Trace className={`msg-tool ${item.status}`}>
    <TraceCollapsible>
      <TraceCollapsibleTrigger>
        <TraceLine status={TRACE[item.status]}><TraceIcon><Terminal/></TraceIcon><TraceTitle><b className="font-medium">{item.name}</b> <code className="font-mono text-xs">{item.summary}</code></TraceTitle></TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        {item.diff && <Diff text={item.diff} className="max-h-72"/>}
        {(item.output || !item.diff) && <pre className="max-h-72 overflow-auto font-mono text-xs whitespace-pre-wrap">{item.output || (item.status === 'running' ? 'Running…' : 'No output.')}</pre>}
      </TraceCollapsibleContent>
    </TraceCollapsible>
    {item.files.map((f) => { const open = onFile(f); return open && <Button key={f} variant="outline" size="xs" className="tool-file w-fit" onClick={open}><FileText data-icon="inline-start"/>{folderName(f)}</Button>; })}
  </Trace>;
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
export default function ChatPane({ session, chatId, past, hostRoot, onOpenFile, onBack, onShowFiles, onReopen, onOpenSession, refresh, nav, side }) {
  const [view, setView] = useState(null);
  const [started, setStarted] = useState('');
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);
  const [sending, setSending] = useState('');
  const [catalog, setCatalog] = useState(null);
  const [catalogRound, setCatalogRound] = useState(0);
  const [panel, setPanel] = useState('');
  const [restoring, setRestoring] = useState(null);
  const [sideChat, setSideChat] = useState(null);
  const [restore, setRestore] = useState(null);
  const [thinking, setThinking] = useState(true);
  const [percent, setPercent] = useState(null);
  const [restarting, setRestarting] = useState(false);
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
  const openFile = (file) => { const rel = libraryPath(hostRoot, file, cwd); return rel && onOpenFile && (() => onOpenFile(rel)); };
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
  const showThinking = (on) => { setThinking(on); try { localStorage.setItem('homebot-thinking', on ? 'on' : 'off'); } catch {} };
  const editable = session && !side && !working;

  const links = useRef(null);
  links.current = (href) => {
    const { url, file } = linkTarget(hostRoot, href, cwd);
    return file && onOpenFile ? { open: () => onOpenFile(file) } : { url };
  };
  const markdown = useMemo(() => markdownFor((href) => links.current(href)), []);

  return <section className={`${side ? 'side-chat' : 'chat-pane'} flex size-full min-h-0 min-w-0 flex-col bg-background`} aria-label={side ? 'Side chat' : 'Chat'}>
    {!side && <header className="flex h-12 shrink-0 items-center gap-2 border-b px-2">
      {nav}
      <Button variant="ghost" size="icon-sm" onClick={onBack} aria-label="Back to files"><ChevronLeft/></Button>
      <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{session?.name || past?.title || 'Past chat'}</div><div className="truncate text-xs text-muted-foreground">{PROVIDERS[provider]}{cwd && ` · ${libraryPath(hostRoot, cwd) ?? cwd}`}</div></div>
      {onShowFiles && <Button variant="ghost" size="icon-sm" onClick={onShowFiles} aria-label="Show files" title="Show files beside the chat"><FilesIcon/></Button>}
      {session && <ChatMenu provider={provider} started={!!id} thinking={thinking} onThinking={showThinking} onOpen={setPanel} onFork={() => fork()} onSide={openSide} onRestart={restart}/>}
    </header>}
    {offline && <Marker variant="separator" className="px-4 py-1" role="status"><MarkerContent>Reconnecting…</MarkerContent></Marker>}
    <MessageScrollerProvider autoScroll>
      <MessageScroller className="min-h-0 flex-1">
        <MessageScrollerViewport>
          <MessageScrollerContent className="mx-auto w-full max-w-3xl p-4">
            {id && !view && !sending && <div className="flex flex-col gap-3"><Skeleton className="h-10 w-2/3"/><Skeleton className="h-24 w-full"/></div>}
            {!id && !sending && <Empty className="chat-empty">
              <EmptyHeader><EmptyMedia variant="icon"><MessageSquare/></EmptyMedia><EmptyTitle>{PROVIDERS[provider]} is ready in {libraryPath(hostRoot, cwd) || cwd}</EmptyTitle></EmptyHeader>
            </Empty>}
            {view?.items.map((item) => <MessageScrollerItem key={item.id} messageId={item.id} scrollAnchor={item.kind === 'user'}>
              <Item item={item} onFile={openFile} markdown={markdown} thinking={thinking}
                onEdit={editable ? fork : null} onRestore={editable && provider === 'claude' ? setRestoring : null}
                onStopTask={session && provider === 'claude' ? (task) => act(`chats/${id}/control`, { action: 'stopTask', args: { task: task.task } }) : null}/>
            </MessageScrollerItem>)}
            {sending && <MessageScrollerItem key="sending" messageId="sending"><Item item={{ kind: 'user', text: sending }}/></MessageScrollerItem>}
            {(sending || view?.state === 'working') && !view?.asks.length && <Marker className="msg-working" role="status"><MarkerIcon><Spinner/></MarkerIcon><MarkerContent className="shimmer">Working</MarkerContent></Marker>}
            {restarting && <Marker role="status"><MarkerIcon><Spinner/></MarkerIcon><MarkerContent className="shimmer">Restarting</MarkerContent></Marker>}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton/>
      </MessageScroller>
    </MessageScrollerProvider>
    <div className="mx-auto flex w-full max-w-3xl shrink-0 flex-col gap-2 p-3 pt-0">
      {view?.asks.map((ask) => <Ask key={ask.id} ask={ask} onAnswer={(reply) => act(`chats/${id}/answer`, { askId: ask.id, ...reply })}/>)}
      {error && <Alert variant="destructive" className="chat-error"><AlertDescription>{error}</AlertDescription></Alert>}
      {view?.queue?.map((q) => <div key={q.id} className="queued flex items-center gap-2 rounded-lg border border-dashed px-3 py-1 text-sm">
        <span className="shrink-0 text-xs text-muted-foreground">Next</span><span className="min-w-0 flex-1 truncate">{splitAttached(q.text).text}</span>
        <Button variant="ghost" size="icon-xs" onClick={() => act(`chats/${id}/unqueue`, { queueId: q.id })} aria-label="Remove queued message"><X/></Button>
      </div>)}
      {session ? <Composer session={current} provider={provider} cwd={cwd} catalog={catalog} busy={working} canStop={!!id && !restarting} restore={restore}
          onSend={send} onStop={stop} onChange={change}
          extra={{ side, meter: percent !== null && !side && <Button variant="ghost" size="sm" className="context-meter text-muted-foreground" onClick={() => setPanel('context')} aria-label={`Context ${percent}% used`}>{percent}%</Button> }}/>
        : <Button variant="outline" className="self-center" onClick={onReopen}><RotateCcw data-icon="inline-start"/>Reopen as session</Button>}
    </div>
    {session && !side && <>
      <ContextDialog chatId={id} open={panel === 'context'} onClose={() => setPanel('')}/>
      <McpDialog chatId={id} open={panel === 'mcp'} onClose={() => setPanel('')} onRestart={restart}/>
      <ChangesSheet cwd={cwd} open={panel === 'changes'} onClose={() => setPanel('')}/>
      <RestoreDialog chatId={id} item={restoring} onClose={() => setRestoring(null)}/>
      <Sheet open={!!sideChat} onOpenChange={(next) => !next && closeSide()}>
        <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-xl">
          <SheetHeader><SheetTitle>Side chat</SheetTitle><SheetDescription>Knows this conversation. Nothing here is added to it.</SheetDescription></SheetHeader>
          <div className="min-h-0 flex-1">{sideChat && <ChatPane key={sideChat.id} side session={sideChat} hostRoot={hostRoot} refresh={refresh}/>}</div>
        </SheetContent>
      </Sheet>
    </>}
  </section>;
}
