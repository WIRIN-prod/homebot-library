'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Maximize2, X } from 'lucide-react';
import KeyBar from './key-bar';
import { tmux, W } from '../../lib/terminal/api';

const asks = (p) => p.prompt || p.agent?.state === 'blocked';
const dotOf = (windows = []) => (windows.some((w) => (w.panes || []).some(asks)) ? 'asking' : windows.some((w) => w.running) ? 'running' : '');

// goto: { window, pane } to show once connected, from the agent list or a notification
export default function TerminalPane({ session, data, sessions, tabs, onSwitch, onCloseTab, goto, onWent, refresh, onGone, toast, onShowFiles, onFullWidth }) {
  const host = useRef(null);
  const engine = useRef(null);
  const view = useRef(null);
  const latest = useRef({});
  const [conn, setConn] = useState('wait');
  const [history, setHistory] = useState(false);
  const [tries, setTries] = useState(0);
  const [mods, setMods] = useState({ ctrl: false, alt: false });
  const [viewName, setViewName] = useState(null);

  // the window this pane shows: the one its tmux view is on, else the session's active one
  const index = view.current && data ? data.views[view.current] : undefined;
  const win = data?.windows.find((w) => w.index === index) || data?.windows.find((w) => w.active) || data?.windows[0] || null;
  latest.current = { win, refresh, onGone, toast };

  useEffect(() => {
    let disposed = false;
    setConn('wait'); setHistory(false); setMods({ ctrl: false, alt: false }); view.current = null; setViewName(null);
    import('../../lib/terminal/engine').then(({ createTerminal }) => {
      if (disposed) return;
      engine.current = createTerminal(host.current, {
        session,
        fontSize: Number(localStorage.getItem('homebot-term-font')) || 13,
        getWindow: () => latest.current.win,
        onState: (state, retry = 0) => { setConn(state); setTries(retry); },
        onView: (name) => { view.current = name; setViewName(name); },
        onScrollback: setHistory,
        onMods: setMods,
        onGone: () => latest.current.onGone(),
        refresh: () => latest.current.refresh(),
        toast: (message) => latest.current.toast(message),
      });
    });
    return () => { disposed = true; engine.current?.dispose(); engine.current = null; };
  }, [session]);

  useEffect(() => { if (win && !win.inMode) setHistory(false); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  // switches only this view: other devices looking at the session keep their window
  const show = (target) => tmux(`${W(view.current, target)}/select`, { method: 'POST' }).then(refresh, (e) => toast(e.message));
  useEffect(() => {
    if (!goto || !viewName) return;
    show(`${goto.window}.${goto.pane}`).finally(onWent);
  }, [goto, viewName]); // eslint-disable-line react-hooks/exhaustive-deps

  // a question anywhere in this session: say so, and offer the way there when it is not on screen
  const askWindow = win?.panes?.some(asks) ? win : data?.windows.find((w) => w.panes?.some(asks));
  const asking = askWindow?.panes.find(asks);

  return <section className="term-pane" aria-label={`Terminal ${session}`}>
    <header className="term-head">
      <button className="term-back" onClick={onShowFiles}><ArrowLeft size={14}/> Files</button>
      <div className="term-tabs" role="tablist" aria-label="Open sessions">
        {tabs.map((name) => {
          const s = sessions.find((x) => x.name === name), on = name === session;
          return <span className={`term-tab ${on ? 'on' : ''}`} key={name} ref={on ? (el) => el?.scrollIntoView({ inline: 'nearest', block: 'nearest' }) : undefined}>
            <button role="tab" aria-selected={on} onClick={() => onSwitch(name)} title={s?.windows.find((w) => w.active)?.cwd || name}><span className={`session-dot ${dotOf(s?.windows)}`}/>{name}</button>
            {on && <button className="term-tab-close" onClick={() => onCloseTab(name)} aria-label={`Close tab ${name}`}><X size={13}/></button>}
          </span>;
        })}
      </div>
      <span className={`term-conn ${conn}`} role="status"><span>{conn === 'ok' ? 'Connected' : conn === 'wait' ? 'Connecting…' : 'Offline'}</span></span>
      {onFullWidth && <button className="icon-button term-full" onClick={onFullWidth} aria-label="Terminal full width" title="Terminal full width"><Maximize2 size={14}/></button>}
    </header>
    {data?.windows.length > 1 && <div className="window-tabs" role="tablist" aria-label="Windows">
      {data.windows.map((w) => <button key={w.index} role="tab" aria-selected={w.index === win?.index} onClick={() => viewName && show(w.index)} title={w.cwd}>
        <span className={`session-dot ${dotOf([w])}`}/><i>{w.index}</i>{w.name}
      </button>)}
    </div>}
    {asking && <div className="term-ask" role="status">
      <span className="session-dot asking"/>
      <span>{askWindow !== win && <b>{askWindow.name} </b>}{asking.prompt?.question || asking.status?.last || 'Waiting for you'}</span>
      {askWindow !== win ? <button onClick={() => viewName && show(`${askWindow.index}.${asking.index}`)}>Go</button> : <small>answer below</small>}
    </div>}
    <div className="term-body">
      <div className="term-host" ref={host}/>
      {conn === '' && <div className="term-banner">{tries > 2 ? 'Can’t reach the terminal server. Retrying…' : 'Reconnecting…'}<button onClick={() => engine.current?.reconnect()}>Retry now</button></div>}
      {history && <div className="term-history">History · scroll down to return<button onClick={() => engine.current?.exitHistory()}>Exit</button></div>}
    </div>
    <KeyBar engine={engine} mods={mods}/>
  </section>;
}
