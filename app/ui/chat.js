'use client';

// One conversation with Claude or Codex: an open session, or a past chat you are reading.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { ArrowUp, ChevronLeft, FileText, Files as FilesIcon, MessageSquare, RotateCcw, Square, Terminal } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Bubble, BubbleContent } from '@/components/ui/bubble';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Field, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from '@/components/ui/input-group';
import { Marker, MarkerContent, MarkerIcon } from '@/components/ui/marker';
import { Message, MessageContent } from '@/components/ui/message';
import { MessageScroller, MessageScrollerButton, MessageScrollerContent, MessageScrollerItem, MessageScrollerProvider, MessageScrollerViewport } from '@/components/ui/message-scroller';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Trace, TraceCollapsible, TraceCollapsibleContent, TraceCollapsibleTrigger, TraceIcon, TraceLine, TraceTitle } from '@/components/ui/trace';
import { agentApi, applyEvent, eventsUrl, libraryPath, linkTarget, MODES, PROVIDERS } from '../../lib/chat';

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

function Item({ item, onFile, markdown }) {
  if (item.kind === 'user') return <Message align="end" className="msg-user"><MessageContent><Bubble variant="secondary" align="end"><BubbleContent className="whitespace-pre-wrap">{item.text}</BubbleContent></Bubble></MessageContent></Message>;
  if (item.kind === 'note') return <Marker className="msg-note"><MarkerContent>{item.text}</MarkerContent></Marker>;
  if (item.kind === 'assistant') return item.text ? <Message className="msg-agent"><MessageContent><Bubble variant="ghost"><BubbleContent><div className="markdown-body"><ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]} components={markdown}>{item.text}</ReactMarkdown></div></BubbleContent></Bubble></MessageContent></Message> : null;
  return <Trace className={`msg-tool ${item.status}`}>
    <TraceCollapsible>
      <TraceCollapsibleTrigger>
        <TraceLine status={TRACE[item.status]}><TraceIcon><Terminal/></TraceIcon><TraceTitle><b className="font-medium">{item.name}</b> <code className="font-mono text-xs">{item.summary}</code></TraceTitle></TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent><pre className="max-h-72 overflow-auto font-mono text-xs whitespace-pre-wrap">{item.output || (item.status === 'running' ? 'Running…' : 'No output.')}</pre></TraceCollapsibleContent>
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
export default function ChatPane({ session, chatId, past, hostRoot, onOpenFile, onBack, onShowFiles, onReopen, refresh, nav }) {
  const [view, setView] = useState(null);
  const [started, setStarted] = useState('');
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState('');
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

  const act = async (path, body) => {
    setError('');
    try { return (await agentApi(path, body)) || true; } catch (e) { setError(e.message); return false; }
  };
  const busy = !!sending || view?.state === 'working' || !!view?.asks.length;
  const stop = () => id && act(`chats/${id}/stop`, {});
  async function send() {
    const message = text;
    if (!message.trim() || busy) return;
    setSending(message); setText('');
    const sent = await act(`sessions/${session.id}/send`, { text: message });
    if (!sent) { setText(message); setSending(''); return; }
    setStarted(sent.chat);
    if (view) setSending(''); // already listening: the message arrives as an event
    refresh();
  }
  const change = async (fields) => { if (await act(`sessions/${session.id}`, fields)) refresh(); };
  const openFile = (file) => { const rel = libraryPath(hostRoot, file, cwd); return rel && (() => onOpenFile(rel)); };

  const links = useRef(null);
  links.current = (href) => {
    const { url, file } = linkTarget(hostRoot, href, cwd);
    return file ? { open: () => onOpenFile(file) } : { url };
  };
  const markdown = useMemo(() => markdownFor((href) => links.current(href)), []);

  return <section className="chat-pane flex size-full min-h-0 min-w-0 flex-col bg-background" aria-label="Chat">
    <header className="flex h-12 shrink-0 items-center gap-2 border-b px-2">
      {nav}
      <Button variant="ghost" size="icon-sm" onClick={onBack} aria-label="Back to files"><ChevronLeft/></Button>
      <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{session?.name || past?.title || 'Past chat'}</div><div className="truncate text-xs text-muted-foreground">{PROVIDERS[provider]}{cwd && ` · ${libraryPath(hostRoot, cwd) ?? cwd}`}</div></div>
      {onShowFiles && <Button variant="ghost" size="icon-sm" onClick={onShowFiles} aria-label="Show files" title="Show files beside the chat"><FilesIcon/></Button>}
    </header>
    {offline && <Marker variant="separator" className="px-4 py-1" role="status"><MarkerContent>Reconnecting…</MarkerContent></Marker>}
    <MessageScrollerProvider autoScroll>
      <MessageScroller className="min-h-0 flex-1">
        <MessageScrollerViewport>
          <MessageScrollerContent className="mx-auto w-full max-w-3xl p-4">
            {id && !view && !sending && <div className="flex flex-col gap-3"><Skeleton className="h-10 w-2/3"/><Skeleton className="h-24 w-full"/></div>}
            {!id && !sending && <Empty className="chat-empty">
              <EmptyHeader><EmptyMedia variant="icon"><MessageSquare/></EmptyMedia><EmptyTitle>{PROVIDERS[provider]} is ready in {libraryPath(hostRoot, cwd) || cwd}</EmptyTitle></EmptyHeader>
              <EmptyContent><Field><FieldLabel htmlFor="model">Model</FieldLabel><Input id="model" defaultValue={session?.model} onBlur={(e) => change({ model: e.target.value.trim() })} placeholder="default" spellCheck={false}/></Field></EmptyContent>
            </Empty>}
            {view?.items.map((item) => <MessageScrollerItem key={item.id} messageId={item.id} scrollAnchor={item.kind === 'user'}><Item item={item} onFile={openFile} markdown={markdown}/></MessageScrollerItem>)}
            {sending && <MessageScrollerItem key="sending" messageId="sending"><Item item={{ kind: 'user', text: sending }}/></MessageScrollerItem>}
            {(sending || view?.state === 'working') && !view?.asks.length && <Marker className="msg-working" role="status"><MarkerIcon><Spinner/></MarkerIcon><MarkerContent className="shimmer">Working</MarkerContent></Marker>}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton/>
      </MessageScroller>
    </MessageScrollerProvider>
    <div className="mx-auto flex w-full max-w-3xl shrink-0 flex-col gap-2 p-3 pt-0">
      {view?.asks.map((ask) => <Ask key={ask.id} ask={ask} onAnswer={(reply) => act(`chats/${id}/answer`, { askId: ask.id, ...reply })}/>)}
      {error && <Alert variant="destructive" className="chat-error"><AlertDescription>{error}</AlertDescription></Alert>}
      {session ? <InputGroup className="has-disabled:bg-transparent has-disabled:opacity-100 dark:has-disabled:bg-input/30">
        <InputGroupTextarea value={text} rows={1} className="max-h-48" aria-label="Message" autoFocus={!session.chat} placeholder={busy ? 'Next message…' : 'Message…'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // on a phone Enter makes a new line; the button sends
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !matchMedia('(pointer: coarse)').matches) { e.preventDefault(); send(); }
            if (e.key === 'Escape' && busy) stop();
          }}/>
        <InputGroupAddon align="block-end">
          <Select value={session.mode} onValueChange={(mode) => change({ mode })} items={MODES.map(([value, label]) => ({ value, label }))}>
            <SelectTrigger size="sm" aria-label="Permissions" title="Applies from your next message"><SelectValue/></SelectTrigger>
            <SelectContent><SelectGroup>{MODES.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectGroup></SelectContent>
          </Select>
          {busy ? <InputGroupButton size="icon-sm" variant="secondary" className="ml-auto" onClick={stop} disabled={!id} aria-label="Stop"><Square/></InputGroupButton>
            : <InputGroupButton size="icon-sm" variant="default" className="ml-auto" onClick={send} disabled={!text.trim()} aria-label="Send"><ArrowUp/></InputGroupButton>}
        </InputGroupAddon>
      </InputGroup> : <Button variant="outline" className="self-center" onClick={onReopen}><RotateCcw data-icon="inline-start"/>Reopen as session</Button>}
    </div>
  </section>;
}
