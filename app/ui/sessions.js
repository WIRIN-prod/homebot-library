'use client';

import { useCallback, useEffect, useState } from 'react';
import { SquareTerminal } from 'lucide-react';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import SessionRow from './session-row';
import { Problem, ProjectSelect, useLast } from './forms';
import { tmux } from '../../lib/terminal/api';
import { wantsHiddenUpdates } from './agents';
import { listAgents, STATE_LABEL } from '../../lib/terminal/agents';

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

export function SessionList({ sessions, active, onOpen, onGo, onRename, onClose }) {
  const list = [...sessions].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })); // a stable order
  return list.map((s) => {
    const win = s.windows.find((w) => w.active) || s.windows[0];
    const asking = s.windows.some((w) => w.prompt), running = s.windows.some((w) => w.running);
    // an agent inside says more than the program name; one that is asking is where a tap goes
    const agents = listAgents([s]);
    const agent = agents.find((a) => a.state === 'blocked') || agents[0];
    return <SessionRow key={s.name} name={s.name} icon={SquareTerminal} tone="text-shell!" active={active === s.name} state={asking ? 'asking' : running ? 'running' : agent?.state === 'done' ? 'finished' : ''}
      onOpen={() => (agent?.state === 'blocked' && onGo ? onGo(agent) : onOpen(s.name))} onRename={() => onRename(s.name)} onClose={() => onClose(s.name)}>
      {agent ? <>{agent.agent} · <em className={`not-italic ${agent.state === 'blocked' ? 'blocked font-medium text-warning' : ''}`}>{STATE_LABEL[agent.state]}</em>{agent.line && ` · ${agent.line}`}</> : win?.running ? win.cmd : `Terminal · ${folderName(win?.cwd)}`}
    </SessionRow>;
  });
}

// dialog: { type: 'new', cwd?, project? } | { type: 'rename' | 'close', name, project? } | null
export function SessionDialog({ dialog, hostRoot, projects, onDone }) {
  const [name, setName] = useState('');
  const [cwd, setCwd] = useState('');
  const [cmd, setCmd] = useState('');
  const [project, setProject] = useState('');
  const [presets, setPresets] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!dialog) return;
    setName(dialog.type === 'rename' ? dialog.name : ''); setCwd(dialog.cwd || hostRoot); setCmd(''); setProject(dialog.project || ''); setError(''); setBusy(false);
    if (dialog.type === 'new') tmux('/api/presets').then(setPresets, (e) => setError(e.message));
  }, [dialog, hostRoot]);

  async function submit(event) {
    event?.preventDefault();
    setBusy(true); setError('');
    const session = `/api/sessions/${encodeURIComponent(dialog.name || '')}`;
    try {
      if (dialog.type === 'new') {
        const made = await tmux('/api/sessions', { method: 'POST', body: { name: name || undefined, cwd, cmd, project: project || undefined } });
        onDone({ type: 'new', name: made.name });
      } else if (dialog.type === 'rename') {
        if (project !== (dialog.project || '')) await tmux(`${session}/project`, { method: 'POST', body: { project } });
        if (name !== dialog.name) await tmux(`${session}/rename`, { method: 'POST', body: { to: name } });
        onDone({ type: 'rename', from: dialog.name, name });
      } else {
        await tmux(session, { method: 'DELETE' });
        onDone({ type: 'close', from: dialog.name });
      }
    } catch (e) { setError(e.message); setBusy(false); }
  }

  const shown = useLast(dialog);
  const type = shown?.type;
  const cancel = (open) => { if (!open) onDone(null); };
  if (type === 'close') return <AlertDialog open={!!dialog} onOpenChange={cancel}>
    <AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle className="wrap-anywhere">Close {shown.name}?</AlertDialogTitle><AlertDialogDescription>Programs running in this session will stop.</AlertDialogDescription></AlertDialogHeader>
      <Problem>{error}</Problem>
      <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><Button variant="destructive" onClick={submit} disabled={busy}>Close session</Button></AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
  const run = [...(presets.some((p) => p.cmd === '') ? [] : [{ value: 'shell', label: 'Shell' }]), ...presets.map((p) => ({ value: p.cmd || 'shell', label: p.label }))];
  return <Dialog open={!!dialog} onOpenChange={cancel}>
    <DialogContent>
      <DialogHeader><DialogTitle>{type === 'rename' ? 'Rename session' : 'New session'}</DialogTitle></DialogHeader>
      <form onSubmit={submit}>
        <FieldGroup>
          <Field><FieldLabel htmlFor="term-name">Name</FieldLabel><Input id="term-name" value={name} onChange={(e) => setName(e.target.value)} pattern="[\w.\-]{0,64}" required={type === 'rename'} autoFocus
            title="Letters, digits, dot, dash and underscore" placeholder={type === 'new' ? 'Named after the folder' : ''}/></Field>
          {type === 'new' && <>
            <Field><FieldLabel htmlFor="term-folder">Folder</FieldLabel><Input id="term-folder" value={cwd} onChange={(e) => setCwd(e.target.value)} required/></Field>
            <Field><FieldLabel htmlFor="term-run">Run</FieldLabel>
              <Select value={cmd || 'shell'} onValueChange={(v) => setCmd(v === 'shell' ? '' : v)} items={run}>
                <SelectTrigger id="term-run" className="w-full"><SelectValue/></SelectTrigger>
                <SelectContent><SelectGroup>{run.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}</SelectGroup></SelectContent>
              </Select>
            </Field>
          </>}
          <Field><FieldLabel htmlFor="term-project">Project</FieldLabel><ProjectSelect id="term-project" value={project} onChange={setProject} projects={projects}/></Field>
          <Problem>{error}</Problem>
          <DialogFooter><Button type="button" variant="outline" onClick={() => onDone(null)}>Cancel</Button><Button type="submit" disabled={busy}>{type === 'rename' ? 'Rename' : 'Start session'}</Button></DialogFooter>
        </FieldGroup>
      </form>
    </DialogContent>
  </Dialog>;
}
