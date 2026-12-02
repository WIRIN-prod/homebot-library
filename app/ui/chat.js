'use client';

// Chats with Claude and Codex: the sidebar list, starting one, and the conversation itself.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { ArrowUp, ChevronLeft, FileText, Files as FilesIcon, Square } from 'lucide-react';
import { applyEvent, chatApi, eventsUrl, libraryPath, linkTarget, MODES, PROVIDERS, shownChats } from '../../lib/chat';
import { STATE_LABEL } from '../../lib/terminal/agents';
import { wantsHiddenUpdates } from './agents';

export function useChats() {
  const [state, setState] = useState({ chats: [], loaded: false, error: '' });
  const refresh = useCallback(async () => {
    try {
      const { chats, errors } = await chatApi();
      setState({ chats, loaded: true, error: errors.join(' · ') });
    } catch (e) { setState((old) => ({ ...old, error: e.message })); }
  }, []);
  useEffect(() => {
    let timer, gone = false;
    const tick = async () => {
      if (!document.hidden || wantsHiddenUpdates()) await refresh();
      if (!gone) timer = setTimeout(tick, 3000);
    };
    tick();
    return () => { gone = true; clearTimeout(timer); };
  }, [refresh]);
  return { ...state, refresh };
}

const DOT = { needs: 'asking', working: 'running', done: 'finished' };
const folderName = (p) => p.split('/').filter(Boolean).pop() || p;

export function ChatList({ chats, loaded, error, active, onOpen }) {
  const [all, setAll] = useState(false);
  const shown = shownChats(chats, active, all);
  return <>
    {error && <div className="session-note" role="alert">{error}</div>}
    {!loaded && !error && <div className="skeleton-nav"><i/><i/></div>}
    {loaded && !chats.length && <div className="session-note">No chats yet.</div>}
    {shown.map((c) => <button key={c.id} className={`agent-row chat-row ${active === c.id ? 'agent-current' : ''}`} onClick={() => onOpen(c.id)} title={c.cwd}>
      <span className={`session-dot ${DOT[c.state] || ''}`}/>
      <span className="session-copy">
        <b>{c.title}</b>
        <small>{PROVIDERS[c.provider]} · {folderName(c.cwd)}{c.state !== 'idle' && <> · <em className={c.state === 'needs' ? 'blocked' : ''}>{STATE_LABEL[c.state === 'needs' ? 'blocked' : c.state]}</em></>}</small>
      </span>
    </button>)}
    {chats.length > shown.length && <button className="agent-allow" onClick={() => setAll(true)}>Show all {chats.length}</button>}
  </>;
}

export function NewChat({ cwd, folders, onStarted, onBack }) {
  const [provider, setProvider] = useState('claude');
  const [folder, setFolder] = useState(cwd);
  const [mode, setMode] = useState('ask');
  const [model, setModel] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setFolder(cwd); }, [cwd]);
  useEffect(() => { try { setProvider(localStorage.getItem('homebot-provider') || 'claude'); } catch {} }, []);
  async function start(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      try { localStorage.setItem('homebot-provider', provider); } catch {}
      const { id } = await chatApi('', { provider, cwd: folder.trim(), mode, model: model.trim(), text });
      onStarted(id);
    } catch (err) { setError(err.message); setBusy(false); }
  }
  return <section className="chat-pane" aria-label="New chat">
    <header className="chat-head"><button className="icon-button chat-back" onClick={onBack} aria-label="Back to files"><ChevronLeft size={17}/></button><div className="chat-title"><b>New chat</b></div></header>
    <form className="chat-new" onSubmit={start}>
      <div className="chat-pick" role="radiogroup" aria-label="Agent">
        {Object.entries(PROVIDERS).map(([key, name]) => <button type="button" key={key} role="radio" aria-checked={provider === key} onClick={() => setProvider(key)}>{name}</button>)}
      </div>
      <label>Folder<input value={folder} onChange={(e) => setFolder(e.target.value)} list="chat-folders" spellCheck={false} required/></label>
      <datalist id="chat-folders">{folders.map((f) => <option key={f} value={f}/>)}</datalist>
      <div className="chat-new-row">
        <label>Permissions<select value={mode} onChange={(e) => setMode(e.target.value)}>{MODES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
        <label>Model<input value={model} onChange={(e) => setModel(e.target.value)} placeholder="default" spellCheck={false}/></label>
      </div>
      <label>Message<textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} autoFocus required/></label>
      {error && <p className="chat-error" role="alert">{error}</p>}
      <button className="chat-start" disabled={busy || !text.trim()}>{busy ? 'Starting…' : 'Start chat'}</button>
    </form>
  </section>;
}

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

export default function ChatPane({ id, chat, hostRoot, onOpenFile, onBack, onShowFiles, refresh }) {
  const [view, setView] = useState(null);
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);
  const [text, setText] = useState('');
  const [mode, setMode] = useState('');
  const [sending, setSending] = useState(false);
  const scroller = useRef(null);
  const stick = useRef(true);

  useEffect(() => {
    const source = new EventSource(eventsUrl(id));
    source.onmessage = (m) => { setOffline(false); setView((old) => applyEvent(old, JSON.parse(m.data))); };
    source.onerror = () => setOffline(true); // it retries by itself, and a fresh snapshot follows
    return () => source.close();
  }, [id]);
  useEffect(() => { refresh(); }, [view?.state, view?.asks.length, refresh]); // the sidebar says the same as the chat, at once
  useEffect(() => { const el = scroller.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, [view]);

  const act = async (path, body) => {
    setError('');
    try { await chatApi(`/${id}/${path}`, body); return true; } catch (e) { setError(e.message); return false; }
  };
  const busy = view?.state === 'working' || !!view?.asks.length;
  async function send() {
    if (!text.trim() || busy || sending) return;
    setSending(true); stick.current = true;
    if (await act('send', { text, ...(mode ? { mode } : {}) })) setText('');
    setSending(false);
  }
  const openFile = (file) => { const rel = libraryPath(hostRoot, file, chat?.cwd); return rel && (() => onOpenFile(rel)); };

  const links = useRef(null);
  links.current = (href) => {
    const { url, file } = linkTarget(hostRoot, href, chat?.cwd);
    return file ? { open: () => onOpenFile(file) } : { url };
  };
  const markdown = useMemo(() => markdownFor((href) => links.current(href)), []);

  return <section className="chat-pane" aria-label="Chat">
    <header className="chat-head">
      <button className="icon-button chat-back" onClick={onBack} aria-label="Back to files"><ChevronLeft size={17}/></button>
      <div className="chat-title"><b>{chat?.title || 'Chat'}</b><small>{PROVIDERS[id.split(':')[0]]}{chat?.cwd && ` · ${libraryPath(hostRoot, chat.cwd) ?? chat.cwd}`}</small></div>
      <select aria-label="Permissions" value={mode || view?.mode || 'ask'} onChange={(e) => setMode(e.target.value)} title="Applies from your next message">{MODES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
      {onShowFiles && <button className="icon-button chat-files" onClick={onShowFiles} aria-label="Show files" title="Show files beside the chat"><FilesIcon size={16}/></button>}
    </header>
    {offline && <div className="chat-banner" role="status">Reconnecting…</div>}
    <div className="chat-scroll" ref={scroller} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
      <div className="chat-column">
        {!view && <div className="skeleton-nav"><i/><i/><i/></div>}
        {view?.items.map((item) => <Item key={item.id} item={item} onFile={openFile} markdown={markdown}/>)}
        {view?.state === 'working' && !view.asks.length && <div className="msg-working" role="status"><i/><i/><i/><span>Working</span></div>}
      </div>
    </div>
    <div className="chat-foot">
      <div className="chat-column">
        {view?.asks.map((ask) => <Ask key={ask.id} ask={ask} onAnswer={(reply) => act('answer', { askId: ask.id, ...reply })}/>)}
        {error && <p className="chat-error" role="alert">{error}</p>}
        <div className="composer">
          <textarea value={text} rows={Math.min(8, text.split('\n').length)} aria-label="Message" placeholder={busy ? 'Next message…' : 'Message…'}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              // on a phone Enter makes a new line; the button sends
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !matchMedia('(pointer: coarse)').matches) { e.preventDefault(); send(); }
              if (e.key === 'Escape' && busy) act('stop', {});
            }}/>
          {busy ? <button className="composer-stop" onClick={() => act('stop', {})} aria-label="Stop"><Square size={14}/></button>
            : <button className="composer-send" onClick={send} disabled={!text.trim() || sending} aria-label="Send"><ArrowUp size={17}/></button>}
        </div>
      </div>
    </div>
  </section>;
}
