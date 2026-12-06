'use client';

// The things you type most, one tap away. Kept on this device.
import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { quickReplies } from '../../lib/chat';

const KEY = 'homebot-replies';

export default function QuickReplies({ onSend }) {
  // read at once, not after the first paint: it never renders on the server, and a late row shifts the chat
  const [replies, setReplies] = useState(() => { try { return quickReplies(localStorage.getItem(KEY)); } catch { return quickReplies(null); } });
  const [draft, setDraft] = useState(null); // the list being edited, one to a line
  function save() {
    try { localStorage.setItem(KEY, draft); } catch {}
    setReplies(quickReplies(draft));
    setDraft(null);
  }
  return <div className="quick-replies flex items-center gap-1 overflow-x-auto" role="group" aria-label="Quick replies">
    {replies.map((text) => <Button key={text} variant="outline" size="xs" className="max-w-48 shrink-0" onClick={() => onSend(text)} title={`Send “${text}”`}><span className="truncate">{text}</span></Button>)}
    <Button variant="ghost" size="icon-xs" className="shrink-0 text-muted-foreground" onClick={() => setDraft(replies.join('\n'))} aria-label="Edit quick replies" title="Edit quick replies"><Pencil/></Button>
    <Dialog open={draft !== null} onOpenChange={(open) => !open && setDraft(null)}>
      <DialogContent>
        <DialogHeader><DialogTitle>Quick replies</DialogTitle><DialogDescription>One to a line. A tap sends it straight away.</DialogDescription></DialogHeader>
        <Textarea value={draft ?? ''} onChange={(e) => setDraft(e.target.value)} rows={6} aria-label="Quick replies, one to a line"/>
        <DialogFooter><Button variant="outline" onClick={() => setDraft(null)}>Cancel</Button><Button onClick={save}>Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </div>;
}
