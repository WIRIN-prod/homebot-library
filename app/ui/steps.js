'use client';

// What the agent did: one compact row per tool, and a long run of them folded into one line.
import { useState } from 'react';
import { Brain, Check, ChevronRight, FilePen, FileText, Globe, ListTodo, Plug, Search, SquareTerminal, Wrench, X } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { Trace, TraceCollapsible, TraceCollapsibleContent, TraceCollapsibleTrigger, TraceIcon, TraceLine, TraceTitle } from '@/components/ui/trace';
import { Diff } from './chat-controls';
import { shortened, toolKind } from '../../lib/chat';

const KINDS = {
  shell: [SquareTerminal, 'text-shell'], edit: [FilePen, 'text-warning'], read: [FileText, 'text-link'], search: [Search, 'text-[var(--syn-control)]'],
  web: [Globe, 'text-codex'], task: [ListTodo, 'text-claude'], mcp: [Plug, 'text-codex'], other: [Wrench, 'text-muted-foreground'],
};
const folderName = (p) => p.split('/').filter(Boolean).pop() || p;
const ROW = 'w-full gap-2 border bg-card px-2.5 py-1.5 font-mono text-xs hover:bg-accent';

function Status({ status }) {
  if (status === 'running') return <Spinner className="size-3.5"/>;
  return status === 'error' ? <X className="size-3.5 text-destructive" aria-label="Failed"/> : <Check className="size-3.5 text-success" aria-label="Done"/>;
}

export function Tool({ item, cwd, onFile }) {
  const [Icon, tone] = KINDS[toolKind(item.name)];
  return <Trace className={`msg-tool ${item.status}`}>
    <TraceCollapsible>
      <TraceCollapsibleTrigger className={ROW}>
        <TraceLine status={item.status === 'running' ? 'running' : undefined} className="min-w-0 flex-1 text-xs">
          <TraceIcon className={tone}><Icon/></TraceIcon>
          <TraceTitle><b className="font-semibold text-accent-foreground">{item.name}</b> <span title={item.summary}>{shortened(item.summary, cwd)}</span></TraceTitle>
        </TraceLine>
        <Status status={item.status}/>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        {item.diff && <Diff text={item.diff} className="max-h-72"/>}
        {(item.output || !item.diff) && <pre className="max-h-72 overflow-auto font-mono text-xs whitespace-pre-wrap">{item.output || (item.status === 'running' ? 'Running…' : 'No output.')}</pre>}
      </TraceCollapsibleContent>
    </TraceCollapsible>
    {item.files.map((f) => { const open = onFile(f); return open && <Button key={f} variant="outline" size="xs" className="tool-file w-fit font-mono" onClick={open}><FileText data-icon="inline-start"/>{folderName(f)}</Button>; })}
  </Trace>;
}

export function Thinking({ item }) {
  return <Trace className="msg-thinking"><TraceCollapsible>
    <TraceCollapsibleTrigger className="text-xs"><TraceLine className="text-xs italic"><TraceIcon><Brain/></TraceIcon><TraceTitle>Thinking</TraceTitle></TraceLine></TraceCollapsibleTrigger>
    <TraceCollapsibleContent><p className="text-sm whitespace-pre-wrap">{item.text}</p></TraceCollapsibleContent>
  </TraceCollapsible></Trace>;
}

// open while it is happening, folded once the reply has moved on
export function Steps({ items, live, summary, children }) {
  const [chosen, setChosen] = useState(null);
  const open = chosen ?? live;
  const failed = items.filter((i) => i.status === 'error').length;
  return <div className="msg-steps flex flex-col gap-1.5">
    <Button variant="ghost" size="sm" className="w-fit max-w-full justify-start font-mono text-xs text-muted-foreground" aria-expanded={open} onClick={() => setChosen(!open)}>
      <ChevronRight data-icon="inline-start" className={cn('transition-transform', open && 'rotate-90')}/>
      <span className="truncate">{summary}</span>{failed > 0 && <span className="text-destructive">· {failed} failed</span>}
    </Button>
    {open && <div className="flex flex-col gap-1.5 border-l pl-3">{children}</div>}
  </div>;
}
