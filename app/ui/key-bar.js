'use client';

import { useEffect, useRef } from 'react';
import { KEYS } from '../../lib/terminal/keys';

// Keys act on click, so swiping the bar sideways presses nothing. Held arrows repeat.
export default function KeyBar({ engine, mods }) {
  const timer = useRef(null);
  const repeated = useRef(false);
  const stop = () => { clearTimeout(timer.current); clearInterval(timer.current); };
  useEffect(() => stop, []);

  const act = (what) => {
    navigator.vibrate?.(6);
    if (what === 'ctrl' || what === 'alt') engine.current?.toggleMod(what);
    else if (what === 'paste') engine.current?.pasteClipboard();
    else engine.current?.key(what);
  };
  const down = (e, what, repeats) => {
    e.preventDefault(); // keep the phone keyboard and terminal focus
    stop(); repeated.current = false;
    if (repeats) timer.current = setTimeout(() => { repeated.current = true; act(what); timer.current = setInterval(() => engine.current?.key(what), 60); }, 380);
  };

  return <div className="term-keys" role="toolbar" aria-label="Terminal keys" onContextMenu={(e) => e.preventDefault()}>
    {KEYS.map((key, i) => {
      if (!key) return <i key={i}/>;
      const [label, what, name, repeats] = key;
      return <button key={label} type="button" aria-label={name} aria-pressed={what === 'ctrl' || what === 'alt' ? mods[what] : undefined}
        onPointerDown={(e) => down(e, what, repeats)} onPointerUp={stop} onPointerCancel={stop} onPointerLeave={stop}
        onClick={() => { if (repeated.current) repeated.current = false; else act(what); }}>{label}</button>;
    })}
  </div>;
}
