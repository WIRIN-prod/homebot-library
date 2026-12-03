'use client';

// A file or folder an agent mentioned, in a drawer over the chat: read it or download it without leaving.
import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import Files from './files';

const hiddenIn = (path) => /(^|\/)\./.test(path);

// target: a path inside the library, or null while closed
export default function FileDrawer({ target, onClose }) {
  const [at, setAt] = useState({ path: '', file: '' });
  const [hidden, setHidden] = useState(false);
  // a path with a slash at the end is a folder; anything else is tried as a file first
  useEffect(() => {
    if (target === null) return;
    setAt({ path: '', file: target });
    setHidden(hiddenIn(target));
  }, [target]);

  return <Sheet open={target !== null} onOpenChange={(open) => !open && onClose()}>
    <SheetContent side="left" showCloseButton={false} className="file-drawer gap-0 data-[side=left]:w-full data-[side=left]:sm:max-w-2xl">
      <SheetTitle className="sr-only">File</SheetTitle>
      <SheetDescription className="sr-only">Read or download what the reply mentions</SheetDescription>
      {target !== null && <Files path={at.path} filePath={at.file} hidden={hidden} onToggleHidden={() => setHidden((h) => !h)}
        theme={document.documentElement.classList.contains('dark') ? 'dark' : 'light'}
        onNavigate={(next) => setAt({ path: next.path || '', file: next.file || '' })} onOpened={() => {}} toast={(message) => toast(message)}
        nav={<Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close the file"><X/></Button>}/>}
    </SheetContent>
  </Sheet>;
}
