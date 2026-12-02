'use client';

// What the project, chat and terminal dialogs share.
import { useRef } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export function ProjectSelect({ id, value, onChange, projects }) {
  const items = [{ value: 'none', label: 'No project' }, ...projects.map((p) => ({ value: p.id, label: p.label }))];
  return <Select value={value || 'none'} onValueChange={(v) => onChange(v === 'none' ? '' : v)} items={items}>
    <SelectTrigger id={id} className="w-full"><SelectValue/></SelectTrigger>
    <SelectContent><SelectGroup>{items.map((i) => <SelectItem key={i.value} value={i.value}>{i.label}</SelectItem>)}</SelectGroup></SelectContent>
  </Select>;
}

// Keeps what a dialog was showing while it animates away.
export function useLast(value) {
  const last = useRef(value);
  if (value) last.current = value;
  return last.current;
}

export const Problem = ({ children }) => children ? <Alert variant="destructive" className="form-error"><AlertDescription>{children}</AlertDescription></Alert> : null;
