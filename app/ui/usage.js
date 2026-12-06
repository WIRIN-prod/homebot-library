'use client';

// How much of your plan is left: meters in the chat header, which you can hide.
import { useEffect, useState } from 'react';
import { Gauge } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { Progress, ProgressLabel } from '@/components/ui/progress';
import { agentApi, PROVIDERS, resetsIn } from '../../lib/chat';

const clock = (at) => new Date(at).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
const tone = (left) => (left <= 20 ? '**:data-[slot=progress-indicator]:bg-destructive' : '**:data-[slot=progress-indicator]:bg-sidebar-primary');
// in a narrow pane the meters take their own line under the title; in a middling one they shorten, to leave the chat's name room
const STRIP = 'usage flex items-center gap-x-4 gap-y-1 text-xs text-muted-foreground @max-4xl:order-last @max-4xl:w-full @max-4xl:flex-wrap';

// past its reset time a window is empty again, even before the next answer says so
export const windowsOf = (got, now) => (got.windows || []).map((w) => ({ ...w, left: w.resets && w.resets <= now ? 100 : Math.max(0, 100 - w.used) }));

// got: null until it answers, and when the agent service is too old to say
export function useUsage(provider, turn) {
  const [got, setGot] = useState(null);
  const [now, setNow] = useState(0);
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

  return { got: got?.provider === provider ? got : null, now };
}

// turn: changes when a reply finishes, which is when the numbers move
export default function UsageBar({ provider, turn }) {
  const { got, now } = useUsage(provider, turn);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let chosen = null;
    try { chosen = localStorage.getItem('homebot-usage'); } catch {}
    setOpen(chosen ? chosen === 'shown' : window.innerWidth >= 768); // a phone has no room to spare
  }, []);
  const show = (next) => {
    setOpen(next);
    try { localStorage.setItem('homebot-usage', next ? 'shown' : 'hidden'); } catch {}
  };

  if (!got) return null;
  const windows = windowsOf(got, now);
  if (!open) {
    const low = windows.some((w) => w.left <= 20);
    return <Button variant="ghost" size="icon-sm" className={cn('usage-show', low && 'text-destructive')} onClick={() => show(true)} aria-label="Show usage" title={windows.map((w) => `${w.label}: ${w.left}% left`).join(', ') || 'Usage'}><Gauge/></Button>;
  }
  return <aside className={STRIP} aria-label={`${PROVIDERS[provider]} usage`}>
    {got.error ? <p className="min-w-0 truncate" title={got.error}>{got.error}</p>
      : !windows.length ? <p>This account reports no limits.</p>
        : windows.map((w) => <div key={w.label} className="usage-window" title={w.resets ? `Resets in ${resetsIn(w.resets, now)}, ${clock(w.resets)}` : undefined}>
          <Progress value={w.left} className={cn('flex-nowrap items-center gap-2 whitespace-nowrap **:data-[slot=progress-track]:order-2 **:data-[slot=progress-track]:w-14 @max-6xl:**:data-[slot=progress-track]:hidden', tone(w.left))} aria-valuetext={`${w.left}% left`}>
            <ProgressLabel className="order-1 text-xs font-normal">{w.label}</ProgressLabel>
            <span className="order-3 tabular-nums">{w.left}% left{w.resets > now && <span className="@4xl:@max-6xl:hidden">, resets in {resetsIn(w.resets, now)}</span>}</span>
          </Progress>
        </div>)}
    <Button variant="ghost" size="xs" className="text-muted-foreground" onClick={() => show(false)} aria-label="Hide usage">Hide usage</Button>
  </aside>;
}
