'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Maximize2, SquareTerminal } from 'lucide-react';
import KeyBar from './key-bar';

export default function TerminalPane({ session, window: startWindow, data, refresh, onGone, toast, onShowFiles, onFullWidth }) {
  const host = useRef(null);
  const engine = useRef(null);
  const view = useRef(null);
  const latest = useRef({});
  const [conn, setConn] = useState('wait');
  const [history, setHistory] = useState(false);
  const [tries, setTries] = useState(0);
  const [mods, setMods] = useState({ ctrl: false, alt: false });

  // the window this pane shows: the one its tmux view is on, else the session's active one
  const index = view.current && data ? data.views[view.current] : undefined;
  const win = data?.windows.find((w) => w.index === index) || data?.windows.find((w) => w.active) || data?.windows[0] || null;
  latest.current = { win, refresh, onGone, toast };

  useEffect(() => {
    let disposed = false;
    setConn('wait'); setHistory(false); setMods({ ctrl: false, alt: false }); view.current = null;
    import('../../lib/terminal/engine').then(({ createTerminal }) => {
      if (disposed) return;
      engine.current = createTerminal(host.current, {
        session, window: startWindow,
        fontSize: Number(localStorage.getItem('homebot-term-font')) || 13,
        getWindow: () => latest.current.win,
        onState: (state, retry = 0) => { setConn(state); setTries(retry); },
        onView: (name) => { view.current = name; },
        onScrollback: setHistory,
        onMods: setMods,
        onGone: () => latest.current.onGone(),
        refresh: () => latest.current.refresh(),
        toast: (message) => latest.current.toast(message),
      });
    });
    return () => { disposed = true; engine.current?.dispose(); engine.current = null; };
  }, [session, startWindow]);

  useEffect(() => { if (win && !win.inMode) setHistory(false); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  return <section className="term-pane" aria-label={`Terminal ${session}`}>
    <header className="term-head">
      <button className="term-back" onClick={onShowFiles}><ArrowLeft size={14}/> Files</button>
      <SquareTerminal size={15}/><b>{session}</b><small>{win ? (win.running ? win.cmd : win.cwd) : ''}</small>
      <span className={`term-conn ${conn}`} role="status">{conn === 'ok' ? 'Connected' : conn === 'wait' ? 'Connecting…' : 'Offline'}</span>
      {onFullWidth && <button className="icon-button term-full" onClick={onFullWidth} aria-label="Terminal full width" title="Terminal full width"><Maximize2 size={14}/></button>}
    </header>
    <div className="term-body">
      <div className="term-host" ref={host}/>
      {conn === '' && <div className="term-banner">{tries > 2 ? 'Can’t reach the terminal server. Retrying…' : 'Reconnecting…'}<button onClick={() => engine.current?.reconnect()}>Retry now</button></div>}
      {history && <div className="term-history">History · scroll down to return<button onClick={() => engine.current?.exitHistory()}>Exit</button></div>}
    </div>
    <KeyBar engine={engine} mods={mods}/>
  </section>;
}
