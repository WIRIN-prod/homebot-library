'use client';

// One conversation with Claude or Codex: an open session, or a past chat you are reading.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { ArrowUp, ChevronLeft, FileText, Files as FilesIcon, RotateCcw, Square } from 'lucide-react';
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

function Item({ item, onFile, markdown }) {
  if (item.kind === 'user') return <div className="msg-user">{item.text}</div>;
  if (item.kind === 'note') return <div className="msg-note">{item.text}</div>;
  if (item.kind === 'assistant') return item.text ? <div className="msg-agent markdown-body"><ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]} components={markdown}>{item.text}</ReactMarkdown></div> : null;
  return <div className={`msg-tool ${item.status}`}>
    <details>
      <summary><span className="tool-dot" aria-label={item.status}/><b>{item.name}</b><code>{item.summary}</code></summary>
      <pre>{item.output || (item.status === 'running' ? 'Running…' : 'No output.')}</pre>
    </details>
    {item.files.map((f) => { const open = onFile(f); return open && <button key={f} className="tool-file" onClick={open}><FileText size={12}/>{folderName(f)}</button>; })}
  </div>;
}

function Ask({ ask, onAnswer }) {
  const [picked, setPicked] = useState({});
  const [other, setOther] = useState({});
  if (ask.kind === 'permission') return <div className="chat-ask" role="group" aria-label={ask.title}>
    <b>{ask.title}</b>
    {ask.detail && <pre>{ask.detail}</pre>}
    <div className="ask-actions">
      <button className="primary" onClick={() => onAnswer({ decision: 'allow' })}>Allow</button>
      {ask.canAlways && <button onClick={() => onAnswer({ decision: 'always' })}>Always allow</button>}
      <button onClick={() => onAnswer({ decision: 'deny' })}>Deny</button>
    </div>
  </div>;
  const choose = (q, label) => setPicked((old) => {
    const now = old[q.key] || [];
    return { ...old, [q.key]: q.multiSelect ? (now.includes(label) ? now.filter((x) => x !== label) : [...now, label]) : [label] };
  });
  const answers = Object.fromEntries(ask.questions.map((q) => [q.key, other[q.key]?.trim() ? [other[q.key].trim()] : picked[q.key] || []]));
  return <div className="chat-ask" role="group" aria-label={ask.title}>
    {ask.questions.map((q) => <fieldset key={q.key}>
      <legend>{q.question}</legend>
      {q.options.map((o) => <button type="button" key={o.label} className="ask-option" aria-pressed={!other[q.key]?.trim() && !!picked[q.key]?.includes(o.label)} onClick={() => { setOther((old) => ({ ...old, [q.key]: '' })); choose(q, o.label); }}><b>{o.label}</b>{o.description && <small>{o.description}</small>}</button>)}
      <input value={other[q.key] || ''} onChange={(e) => setOther((old) => ({ ...old, [q.key]: e.target.value }))} placeholder="Something else…" aria-label={`Your own answer: ${q.question}`}/>
    </fieldset>)}
    <div className="ask-actions">
      <button className="primary" disabled={Object.values(answers).some((a) => !a.length)} onClick={() => onAnswer({ decision: 'allow', answers })}>Send answer</button>
      <button onClick={() => onAnswer({ decision: 'deny' })}>Skip</button>
    </div>
  </div>;
}

// session: an open one (you can write), or null for a past chat; past: that chat's details when known
export default function ChatPane({ session, chatId, past, hostRoot, onOpenFile, onBack, onShowFiles, onReopen, refresh }) {
  const [view, setView] = useState(null);
  const [started, setStarted] = useState('');
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState('');
  const scroller = useRef(null);
  const stick = useRef(true);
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
  useEffect(() => { const el = scroller.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, [view, sending]);

  const act = async (path, body) => {
    setError('');
    try { return (await agentApi(path, body)) || true; } catch (e) { setError(e.message); return false; }
  };
  const busy = !!sending || view?.state === 'working' || !!view?.asks.length;
  const stop = () => id && act(`chats/${id}/stop`, {});
  async function send() {
    const message = text;
    if (!message.trim() || busy) return;
    stick.current = true; setSending(message); setText('');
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

  return <section className="chat-pane" aria-label="Chat">
    <header className="chat-head">
      <button className="icon-button chat-back" onClick={onBack} aria-label="Back to files"><ChevronLeft size={17}/></button>
      <div className="chat-title"><b>{session?.name || past?.title || 'Past chat'}</b><small>{PROVIDERS[provider]}{cwd && ` · ${libraryPath(hostRoot, cwd) ?? cwd}`}</small></div>
      {session && <select aria-label="Permissions" value={session.mode} onChange={(e) => change({ mode: e.target.value })} title="Applies from your next message">{MODES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>}
      {onShowFiles && <button className="icon-button chat-files" onClick={onShowFiles} aria-label="Show files" title="Show files beside the chat"><FilesIcon size={16}/></button>}
    </header>
    {offline && <div className="chat-banner" role="status">Reconnecting…</div>}
    <div className="chat-scroll" ref={scroller} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
      <div className="chat-column">
        {id && !view && !sending && <div className="skeleton-nav"><i/><i/><i/></div>}
        {!id && !sending && <div className="chat-empty">
          <b>{PROVIDERS[provider]} is ready in {libraryPath(hostRoot, cwd) || cwd}</b>
          <label>Model<input defaultValue={session?.model} onBlur={(e) => change({ model: e.target.value.trim() })} placeholder="default" spellCheck={false}/></label>
        </div>}
        {view?.items.map((item) => <Item key={item.id} item={item} onFile={openFile} markdown={markdown}/>)}
        {sending && <div className="msg-user">{sending}</div>}
        {(sending || view?.state === 'working') && !view?.asks.length && <div className="msg-working" role="status"><i/><i/><i/><span>Working</span></div>}
      </div>
    </div>
    <div className="chat-foot">
      <div className="chat-column">
        {view?.asks.map((ask) => <Ask key={ask.id} ask={ask} onAnswer={(reply) => act(`chats/${id}/answer`, { askId: ask.id, ...reply })}/>)}
        {error && <p className="chat-error" role="alert">{error}</p>}
        {session ? <div className="composer">
          <textarea value={text} rows={Math.min(8, text.split('\n').length)} aria-label="Message" autoFocus={!session.chat} placeholder={busy ? 'Next message…' : 'Message…'}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              // on a phone Enter makes a new line; the button sends
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !matchMedia('(pointer: coarse)').matches) { e.preventDefault(); send(); }
              if (e.key === 'Escape' && busy) stop();
            }}/>
          {busy ? <button className="composer-stop" onClick={stop} disabled={!id} aria-label="Stop"><Square size={14}/></button>
            : <button className="composer-send" onClick={send} disabled={!text.trim()} aria-label="Send"><ArrowUp size={17}/></button>}
        </div> : <button className="chat-start" onClick={onReopen}><RotateCcw size={14}/> Reopen as session</button>}
      </div>
    </div>
  </section>;
}
