'use client';

// How much of your plan is left: down the left of a wide chat, one line above a narrow one.
import { useEffect, useState } from 'react';
import { cn } from 'cn';
import { Progress, ProgressLabel } from '@/components/ui/progress';
import { agentApi, PROVIDERS, resetsIn } from '../../lib/chat';

const clock = (at) => new Date(at).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
const tone = (left) => (left <= 5 ? '**:data-[slot=progress-indicator]:bg-destructive' : left <= 20 ? '**:data-[slot=progress-indicator]:bg-warning' : '');

// turn: changes when a reply finishes, which is when the numbers move
export default function UsageBar({ provider, turn }) {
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

  if (got?.provider !== provider) return null;
  return <aside className="usage flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b px-3 py-1.5 font-mono text-xs @3xl:w-48 @3xl:flex-col @3xl:flex-nowrap @3xl:items-stretch @3xl:gap-5 @3xl:border-r @3xl:border-b-0 @3xl:py-4" aria-label={`${PROVIDERS[provider]} usage`}>
    <div className="hidden font-semibold text-accent-foreground @3xl:block">{PROVIDERS[provider]} usage</div>
    {got.error ? <p className="text-muted-foreground">{got.error}</p>
      : !got.windows.length ? <p className="text-muted-foreground">This account reports no limits.</p>
        : got.windows.map((w) => {
          // past its reset time a window is empty again, even before the next answer says so
          const left = w.resets && w.resets <= now ? 100 : Math.max(0, 100 - w.used);
          return <div key={w.label} className="usage-window flex items-center gap-2 @3xl:flex-col @3xl:items-stretch @3xl:gap-1">
            <Progress value={left} className={cn('w-auto items-center gap-2 @3xl:w-full', tone(left))} aria-valuetext={`${left}% left`}>
              <ProgressLabel className="text-xs">{w.label}</ProgressLabel>
              <span className="ml-auto text-muted-foreground tabular-nums">{left}% left</span>
            </Progress>
            {w.resets && <div className="text-muted-foreground" title={`Resets ${clock(w.resets)}`}>resets in {resetsIn(w.resets, now)}<span className="hidden @3xl:block">{clock(w.resets)}</span></div>}
          </div>;
        })}
  </aside>;
}
