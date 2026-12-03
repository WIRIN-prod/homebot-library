'use client';

// Sidebar entries for the Android app: get it or update it, and its one setting.
import { useEffect, useState } from 'react';
import { Smartphone, Volume2, VolumeX } from 'lucide-react';
import { SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar';
import { appOffer, native } from '../../lib/app';

export default function AppMenu() {
  const [offer, setOffer] = useState(null);
  const [volume, setVolume] = useState(null); // null outside the app

  useEffect(() => {
    const app = native();
    const look = () => fetch('/api/app', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {}))
      .then((d) => setOffer(appOffer(d.version, app?.version())), () => {});
    // reopening the app resumes it rather than reloading, so look again whenever it comes back
    const seen = () => { if (!document.hidden) look(); };
    look();
    if (app) {
      let on = true;
      try { on = localStorage.getItem('homebot-volume') !== 'off'; } catch {}
      app.setVolumeScroll(on);
      setVolume(on);
    }
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, []);

  const flip = () => {
    native().setVolumeScroll(!volume);
    try { localStorage.setItem('homebot-volume', volume ? 'off' : 'on'); } catch {}
    setVolume(!volume);
  };

  return <>
    {offer && <SidebarMenuItem><SidebarMenuButton render={<a href="/api/app?file=1" download="homebot.apk"/>}><Smartphone/><span>{offer}</span></SidebarMenuButton></SidebarMenuItem>}
    {volume !== null && <SidebarMenuItem><SidebarMenuButton onClick={flip}>{volume ? <Volume2/> : <VolumeX/>}<span>Volume keys scroll: {volume ? 'on' : 'off'}</span></SidebarMenuButton></SidebarMenuItem>}
  </>;
}
