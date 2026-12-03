'use client';

// How much of your plan is left: a small card floating over the chat's top right, which you can hide.
import { useEffect, useState } from 'react';
import { Gauge, X } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { Progress, ProgressLabel } from '@/components/ui/progress';
import { agentApi, PROVIDERS, resetsIn } from '../../lib/chat';

const clock = (at) => new Date(at).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
const tone = (left) => (left <= 5 ? '**:data-[slot=progress-indicator]:bg-destructive' : left <= 20 ? '**:data-[slot=progress-indicator]:bg-warning' : '');

// turn: changes when a reply finishes, which is when the numbers move
export default function UsageBar({ provider, turn }) {
  const [got, setGot] = useState(null);
  const [now, setNow] = useState(0);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let chosen = null;
    try { chosen = localStorage.getItem('homebot-usage'); } catch {}
    setOpen(chosen ? chosen === 'shown' : window.innerWidth >= 768); // on a phone it would cover the text
  }, []);
  const show = (next) => {
    setOpen(next);
    try { localStorage.setItem('homebot-usage', next ? 'shown' : 'hidden'); } catch {}
  };

  useEffect(() => {
    let stale = false;
    const look = () => {
      setNow(Date.now());
      if (document.hidden) return;
      agentApi(`usage?provider=${provider}`).then((d) => { if (!stale) setGot({ provider, windows: d.windows }); },
        (e) => { if (!stale) setGot(e.message === 'Not found.' ? null : { provider, error: e.message }); }); // an older agent service has no usage
    };
    look();
    const timer = setInterval(look, 60_000);
    return () => { stale = true; clearInterval(timer); };
  }, [provider, turn]);

  if (got?.provider !== provider) return null;
  // past its reset time a window is empty again, even before the next answer says so
  const windows = (got.windows || []).map((w) => ({ ...w, left: w.resets && w.resets <= now ? 100 : Math.max(0, 100 - w.used) }));
  if (!open) {
    const low = windows.some((w) => w.left <= 20);
    return <Button variant="outline" size="icon-sm" className={cn('usage-show absolute top-2 right-4 z-10 bg-popover', low && 'text-warning')} onClick={() => show(true)} aria-label="Show usage" title={windows.map((w) => `${w.label}: ${w.left}% left`).join(' · ') || 'Usage'}><Gauge/></Button>;
  }
  return <aside className="usage absolute top-2 right-4 z-10 flex w-48 flex-col gap-1.5 rounded-lg border bg-popover/95 p-2 font-mono text-[0.6875rem] shadow-lg" aria-label={`${PROVIDERS[provider]} usage`}>
    <div className="flex items-center justify-between gap-1">
      <span className="font-semibold text-accent-foreground">{PROVIDERS[provider]} usage</span>
      <Button variant="ghost" size="icon-xs" onClick={() => show(false)} aria-label="Hide usage" title="Hide usage"><X/></Button>
    </div>
    {got.error ? <p className="text-muted-foreground">{got.error}</p>
      : !windows.length ? <p className="text-muted-foreground">This account reports no limits.</p>
        : windows.map((w) => <div key={w.label} className="usage-window flex flex-col gap-1" title={w.resets ? `Resets in ${resetsIn(w.resets, now)}, ${clock(w.resets)}` : undefined}>
          <Progress value={w.left} className={cn('items-center gap-1', tone(w.left))} aria-valuetext={`${w.left}% left`}>
            <ProgressLabel className="text-[0.6875rem]">{w.label}</ProgressLabel>
            {w.resets && <span className="truncate text-muted-foreground">· {resetsIn(w.resets, now)}</span>}
            <span className="ml-auto text-muted-foreground tabular-nums">{w.left}% left</span>
          </Progress>
        </div>)}
  </aside>;
}
