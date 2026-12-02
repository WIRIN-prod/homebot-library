'use client';

// Every agent on this server: the sidebar list, and telling you when one needs you or finishes.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, BellOff, X } from 'lucide-react';
import { agentNews, listAgents, STATE_LABEL } from '../../lib/terminal/agents';
import { chatAgents } from '../../lib/chat';

const permission = () => (typeof window.Notification === 'undefined' ? 'unsupported' : window.Notification.permission);
const headline = (n) => `${n.agent} ${n.label || n.session} ${n.kind === 'blocked' ? 'needs you' : 'finished'}`;
export const wantsHiddenUpdates = () => { try { return localStorage.getItem('homebot-notify') !== 'off' && permission() === 'granted'; } catch { return false; } };

// a short two-tone sound, no audio file
let audio = null;
function beep(kind) {
  try {
    audio ||= new AudioContext();
    const t = audio.currentTime, gain = audio.createGain(); gain.connect(audio.destination);
    gain.gain.setValueAtTime(0.0001, t); gain.gain.exponentialRampToValueAtTime(0.12, t + 0.02); gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    (kind === 'blocked' ? [880, 660] : [660, 880]).forEach((f, i) => {
      const o = audio.createOscillator(); o.frequency.value = f; o.connect(gain); o.start(t + i * 0.14); o.stop(t + i * 0.14 + 0.12);
    });
  } catch {}
}

async function tellSystem(n, open) {
  if (permission() !== 'granted' || (!document.hidden && document.hasFocus())) return;
  const options = { body: n.line.slice(0, 140), tag: n.key, data: { key: n.key, session: n.session } };
  const worker = await navigator.serviceWorker?.getRegistration().catch(() => null);
  if (worker) return worker.showNotification(headline(n), options).catch(() => {});
  try {
    const note = new window.Notification(headline(n), options);
    note.onclick = () => { window.focus(); note.close(); open(n); };
  } catch {}
}

export function useAgents({ sessions, chats, loaded, term, onOpen }) {
  const agents = useMemo(() => [...listAgents(sessions), ...chatAgents(chats)], [sessions, chats]);
  const [on, setOn] = useState(true);
  const [asked, setAsked] = useState('unsupported');
  const [notices, setNotices] = useState([]);
  const seen = useRef(null);
  const latest = useRef({});
  latest.current = { agents, term, on, onOpen };
  const dismiss = useCallback((id) => setNotices((old) => old.filter((n) => n.id !== id)), []);
  const allow = useCallback(async () => {
    if (permission() === 'default') await window.Notification.requestPermission();
    setAsked(permission());
  }, []);
  const toggle = () => {
    setOn(!on);
    try { localStorage.setItem('homebot-notify', on ? 'off' : 'on'); } catch {}
    if (on) setNotices([]); else allow();
  };

  useEffect(() => {
    try { setOn(localStorage.getItem('homebot-notify') !== 'off'); } catch {}
    setAsked(permission());
    // a tapped system notification
    const tapped = (e) => {
      if (e.data?.homebot !== 'open') return;
      const agent = latest.current.agents.find((a) => a.key === e.data.key);
      if (agent) latest.current.onOpen(agent);
    };
    navigator.serviceWorker?.addEventListener('message', tapped);
    return () => navigator.serviceWorker?.removeEventListener('message', tapped);
  }, []);
  useEffect(() => { if (asked === 'granted') navigator.serviceWorker?.register('/sw.js').catch(() => {}); }, [asked]);

  useEffect(() => {
    if (!loaded) return;
    const step = agentNews(seen.current, agents);
    seen.current = step.seen;
    const watching = !document.hidden && document.hasFocus() ? latest.current.term : '';
    const fresh = latest.current.on ? step.news.filter((n) => n.session !== watching).map((n) => ({ ...n, id: `${n.key}:${n.kind}:${n.since}` })) : [];
    fresh.forEach((n) => tellSystem(n, latest.current.onOpen));
    if (fresh.length) beep(fresh.some((n) => n.kind === 'blocked') ? 'blocked' : 'done');
    // drop what is out of date: answered questions, closed agents, and whatever you are now looking at
    setNotices((old) => [...old.filter((o) => !fresh.some((n) => n.key === o.key)), ...fresh].filter((n) => {
      const now = agents.find((a) => a.key === n.key);
      return now && n.session !== watching && (n.kind !== 'blocked' || now.state === 'blocked');
    }).slice(-3));
  }, [agents, loaded]);
  useEffect(() => { setNotices((old) => old.filter((n) => n.session !== term)); }, [term]);

  const waiting = agents.filter((a) => a.state === 'blocked').length;
  useEffect(() => { document.title = waiting ? `(${waiting}) Homebot Library` : 'Homebot Library'; }, [waiting]);

  return { agents, waiting, notices, dismiss, on, toggle, canAllow: on && asked === 'default', allow };
}

export function AgentSection({ agents: every, on, toggle, canAllow, allow, active, onOpen }) {
  const agents = every.filter((a) => !a.chat); // chats have their own list
  const waiting = agents.filter((a) => a.state === 'blocked').length;
  return <div className="side-section">
    <div className="section-label"><span>TERMINAL AGENTS</span><span className="section-tools">
      {waiting > 0 && <span className="count-pill waiting">{waiting}</span>}
      <button className="section-add" onClick={toggle} aria-label="Agent notifications" aria-pressed={on} title={on ? 'Notifications on' : 'Notifications off'}>{on ? <Bell size={13}/> : <BellOff size={13}/>}</button>
    </span></div>
    {!agents.length && <div className="session-note">No agents running.</div>}
    {agents.map((a) => <button key={a.key} className={`agent-row ${active === a.session ? 'agent-current' : ''}`} onClick={() => onOpen(a)}>
      <span className={`session-dot ${a.state === 'blocked' ? 'asking' : a.state === 'working' ? 'running' : a.state === 'done' ? 'finished' : ''}`}/>
      <span className="session-copy">
        <b>{a.agent} · {a.session}{a.windows > 1 ? ` › ${a.windowName}` : ''}</b>
        <small><em className={a.state}>{STATE_LABEL[a.state]}</em>{a.line && ` · ${a.line}`}</small>
      </span>
    </button>)}
    {canAllow && <button className="agent-allow" onClick={allow}>Also notify me outside this tab</button>}
  </div>;
}

function Notice({ notice, onOpen, onDismiss }) {
  useEffect(() => {
    if (notice.kind === 'blocked') return; // stays until answered or dismissed
    const timer = setTimeout(() => onDismiss(notice.id), 10000);
    return () => clearTimeout(timer);
  }, [notice.id, notice.kind, onDismiss]);
  return <div className={`notice ${notice.kind}`}>
    <span className={`session-dot ${notice.kind === 'blocked' ? 'asking' : 'finished'}`}/>
    <span className="notice-copy"><b>{headline(notice)}</b>{notice.line && <small>{notice.line}</small>}</span>
    <button className="notice-open" onClick={() => { onDismiss(notice.id); onOpen(notice); }}>Open</button>
    <button className="session-tool" onClick={() => onDismiss(notice.id)} aria-label="Dismiss"><X size={14}/></button>
  </div>;
}

export function Notices({ notices, onOpen, onDismiss }) {
  return <div className="notices" role="status" aria-live="polite">{notices.map((n) => <Notice key={n.id} notice={n} onOpen={onOpen} onDismiss={onDismiss}/>)}</div>;
}
