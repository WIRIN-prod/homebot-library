'use client';

// A chat or terminal session under its project: open it, or rename and close it from the menu.
import { MoreHorizontal, Pencil, X } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { SidebarMenuSubButton, SidebarMenuSubItem } from '@/components/ui/sidebar';
import StatusDot from './status-dot';

export default function SessionRow({ name, title, active, state, icon: Icon, tone, className, onOpen, onRename, onClose, children }) {
  return <SidebarMenuSubItem className={cn('session-row group/row flex items-center gap-1 border-l-2 border-transparent', active && 'session-current border-primary', className)}>
    <SidebarMenuSubButton className="session-open h-auto min-w-0 flex-1 cursor-pointer py-1 text-left" isActive={active} title={title} render={<button type="button"/>} onClick={onOpen}>
      <StatusDot state={state} role="img" aria-label={state === 'asking' ? 'Needs you' : state === 'running' ? 'Running' : 'Idle'}/>
      <span className="min-w-0 flex-1"><span className="flex items-center gap-1.5 font-medium">{Icon && <Icon className={cn('size-3.5 shrink-0', tone)} aria-hidden="true"/>}<span className="truncate">{name}</span></span><span className="block truncate text-xs text-muted-foreground">{children}</span></span>
    </SidebarMenuSubButton>
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-xs" className="pointer-fine:opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100"/>} aria-label={`Actions for ${name}`}><MoreHorizontal/></DropdownMenuTrigger>
      <DropdownMenuContent className="w-36">
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={onRename}><Pencil/>Rename</DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={onClose}><X/>Close</DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  </SidebarMenuSubItem>;
}
