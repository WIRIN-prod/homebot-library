'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Pencil, X } from 'lucide-react';
import { tmux } from '../../lib/terminal/api';
import { wantsHiddenUpdates } from './agents';

// The session list, polled while the page is visible, or hidden too when it has to notify you. The last list stays on screen through an outage.
export function useSessions() {
  const [state, setState] = useState({ sessions: [], loaded: false, error: '' });
  const refresh = useCallback(async () => {
    try { const sessions = await tmux('/api/sessions'); setState({ sessions, loaded: true, error: '' }); }
    catch (e) { setState((old) => ({ ...old, error: e.message })); }
  }, []);
  useEffect(() => {
    refresh();
    const timer = setInterval(() => { if (!document.hidden || wantsHiddenUpdates()) refresh(); }, 3000);
    return () => clearInterval(timer);
  }, [refresh]);
  return { ...state, refresh };
}

const folderName = (cwd = '') => cwd.split('/').filter(Boolean).pop() || '/';

export function SessionList({ sessions, loaded, error, active, onOpen, onRename, onClose }) {
  const list = [...sessions].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })); // a stable order
  return <>
    {error && <div className="session-note" role="status">{error}</div>}
    {!error && loaded && !list.length && <div className="session-note">No sessions yet. Press + to start one.</div>}
    {list.map((s) => {
      const win = s.windows.find((w) => w.active) || s.windows[0];
      const asking = s.windows.some((w) => w.prompt), running = s.windows.some((w) => w.running);
      return <div className={`session-row ${active === s.name ? 'session-current' : ''}`} key={s.name}>
        <button className="session-open" onClick={() => onOpen(s.name)}>
          <span className={`session-dot ${asking ? 'asking' : running ? 'running' : ''}`} role="img" aria-label={asking ? 'Needs you' : running ? 'Running' : 'Idle'}/>
          <span className="session-copy"><b>{s.name}</b><small>{win?.running ? win.cmd : folderName(win?.cwd)}</small></span>
        </button>
        <button className="session-tool" onClick={() => onRename(s.name)} aria-label={`Rename ${s.name}`}><Pencil size={13}/></button>
        <button className="session-tool" onClick={() => onClose(s.name)} aria-label={`Close ${s.name}`}><X size={14}/></button>
      </div>;
    })}
  </>;
}

// dialog: { type: 'new', cwd? } | { type: 'rename' | 'close', name } | null
export function SessionDialog({ dialog, hostRoot, onDone }) {
  const ref = useRef(null);
  const [name, setName] = useState('');
  const [cwd, setCwd] = useState('');
  const [cmd, setCmd] = useState('');
  const [presets, setPresets] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!dialog) { ref.current.close(); return; }
    setName(dialog.type === 'rename' ? dialog.name : ''); setCwd(dialog.cwd || hostRoot); setCmd(''); setError(''); setBusy(false);
    if (dialog.type === 'new') tmux('/api/presets').then(setPresets, (e) => setError(e.message));
    ref.current.showModal();
  }, [dialog, hostRoot]);

  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError('');
    const session = `/api/sessions/${encodeURIComponent(dialog.name || '')}`;
    try {
      if (dialog.type === 'new') {
        const made = await tmux('/api/sessions', { method: 'POST', body: { name: name || undefined, cwd, cmd } });
        onDone({ type: 'new', name: made.name });
      } else if (dialog.type === 'rename') {
        if (name !== dialog.name) await tmux(`${session}/rename`, { method: 'POST', body: { to: name } });
        onDone({ type: 'rename', from: dialog.name, name });
      } else {
        await tmux(session, { method: 'DELETE' });
        onDone({ type: 'close', from: dialog.name });
      }
    } catch (e) { setError(e.message); setBusy(false); }
  }

  const type = dialog?.type;
  return <dialog className="session-dialog" ref={ref} onClose={() => { if (dialog) onDone(null); }} aria-labelledby="session-dialog-title">
    <form onSubmit={submit}>
      <h2 id="session-dialog-title">{type === 'rename' ? 'Rename session' : type === 'close' ? `Close ${dialog.name}?` : 'New session'}</h2>
      {type === 'close' ? <p>Programs running in this session will stop.</p> : <label>Name
        <input value={name} onChange={(e) => setName(e.target.value)} pattern="[\w.\-]{0,64}" required={type === 'rename'} autoFocus
          title="Letters, digits, dot, dash and underscore" placeholder={type === 'new' ? 'Named after the folder' : ''}/></label>}
      {type === 'new' && <>
        <label>Folder<input value={cwd} onChange={(e) => setCwd(e.target.value)} required/></label>
        <label>Run<select value={cmd} onChange={(e) => setCmd(e.target.value)}>
          {!presets.some((p) => p.cmd === '') && <option value="">Shell</option>}
          {presets.map((p) => <option key={p.id} value={p.cmd}>{p.label}</option>)}
        </select></label>
      </>}
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="dialog-actions">
        <button type="button" onClick={() => onDone(null)}>Cancel</button>
        <button type="submit" className={type === 'close' ? 'danger' : 'primary'} disabled={busy}>{type === 'rename' ? 'Rename' : type === 'close' ? 'Close session' : 'Start session'}</button>
      </div>
    </form>
  </dialog>;
}
