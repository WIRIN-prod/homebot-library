'use client';

// The frame around Files and Terminal: top bar, sidebar, search and the address bar (?path= ?file= ?term=).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRight, Bot, BookOpenText, Check, ChevronDown, ChevronRight, Code2, Command, FileText, Folder, FolderPlus, GalleryVerticalEnd, Home,
  LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Search, ShieldCheck, SquareTerminal, Sun, X, File,
} from 'lucide-react';
import Files, { FILE_ICON, parentOf } from './files';
import TerminalPane from './terminal-pane';
import { SessionDialog, useSessions } from './sessions';
import { hostPath } from '../../lib/terminal/api';
import { Notices, useAgents } from './agents';
import { addTab, closeTab } from '../../lib/terminal/tabs';
import ChatPane from './chat';
import { ChatDialog, PastChats, ProjectDialog, ProjectList, useWorkspace } from './projects';
import { agentApi, projectFor, relOf } from '../../lib/chat';

function LoginStatus() { return <span className="safe-status"><span className="status-pip"/> PRIVATE SESSION</span>; }

const readRoute = () => { const q = new URLSearchParams(location.search); return { path: q.get('path'), file: q.get('file') || '', term: q.get('term') || '', chat: q.get('chat') || '', s: q.get('s') || '' }; };
const toUrl = ({ path, file, term, chat, s }) => {
  const q = new URLSearchParams();
  if (file) q.set('file', file); else if (path != null && (path || term || chat || s)) q.set('path', path); // "path=" keeps the library beside a terminal or chat
  if (term) q.set('term', term);
  if (chat) q.set('chat', chat);
  if (s) q.set('s', s);
  return q.size ? `/?${q}` : '/';
};
const clampSplit = (n) => Math.max(25, Math.min(75, n));

export default function Shell({ hostRoot }) {
  const router = useRouter();
  const searchRef = useRef(null);
  const [route, setRoute] = useState(null);
  const [rootEntries, setRootEntries] = useState(null);
  const [navExpanded, setNavExpanded] = useState({});
  const [navChildren, setNavChildren] = useState({});
  const [search, setSearch] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileNav, setMobileNav] = useState(false);
  const [theme, setTheme] = useState('light');
  const [recent, setRecent] = useState([]);
  const [toast, setToast] = useState('');
  const [dialog, setDialog] = useState(null);
  const [split, setSplit] = useState(50);
  const [tabs, setTabs] = useState(null);
  const [goto, setGoto] = useState(null);
  const mainRef = useRef(null);
  const seen = useRef(new Set());
  const { sessions, loaded, error, refresh } = useSessions();
  const workspace = useWorkspace();
  const [projectDialog, setProjectDialog] = useState(null);
  const [chatDialog, setChatDialog] = useState(null);

  // changes keeps what it does not name, so an open terminal stays while you move around the library, and the reverse
  const navigate = useCallback((changes, { replace = false } = {}) => {
    const next = { ...readRoute(), ...changes };
    // a terminal, a session's chat and a past chat share one place
    for (const key of ['term', 's', 'chat']) if (changes[key]) for (const other of ['term', 's', 'chat']) if (other !== key) next[other] = '';
    if ('file' in changes && !('path' in changes)) next.path = null;
    if ('path' in changes && !('file' in changes)) next.file = '';
    history[replace ? 'replaceState' : 'pushState']({}, '', toUrl(next));
    setRoute(next); setMobileNav(false);
  }, []);
  // already on it: no extra Back step
  const openSession = useCallback((name) => (readRoute().term === name ? setMobileNav(false) : navigate({ term: name })), [navigate]);
  const openChat = useCallback((id) => (readRoute().s === id ? setMobileNav(false) : navigate({ s: id })), [navigate]);
  const openPast = useCallback((id) => (readRoute().chat === id ? setMobileNav(false) : navigate({ chat: id })), [navigate]);
  const openAgent = useCallback((a) => { if (a.chat) return openChat(a.key); setGoto({ session: a.session, window: a.window, pane: a.pane }); openSession(a.session); }, [openSession, openChat]);
  const openSearch = () => { setSearchOpen(true); setTimeout(()=>searchRef.current?.focus(),20); };
  const goHome = () => navigate({ path: '', term: '', chat: '', s: '' });
  const resize = (percent) => { const next = clampSplit(percent); setSplit(next); try { localStorage.setItem('homebot-split', next); } catch {} };

  useEffect(() => {
    try { setTheme(localStorage.getItem('homebot-theme') || 'light'); setRecent(JSON.parse(localStorage.getItem('homebot-recent')||'[]')); } catch {}
    setSplit(clampSplit(Number(localStorage.getItem('homebot-split')) || 50));
    try { setTabs(JSON.parse(localStorage.getItem('homebot-tabs') || '[]')); } catch { setTabs([]); }
    setRoute(readRoute());
    const onPop = () => setRoute(readRoute());
    const onKey = (event) => {
      // keys typed into a terminal belong to it; Ctrl+Shift+K is the one that opens search from there
      if (event.target.closest?.('.xterm')) {
        if (event.ctrlKey && event.shiftKey && event.key.toLowerCase()==='k') { event.preventDefault(); event.stopPropagation(); openSearch(); }
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase()==='k') { event.preventDefault(); openSearch(); }
      if (event.key==='/' && !['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)) { event.preventDefault(); setSearchOpen(true); searchRef.current?.focus(); }
      if (event.key==='Escape') { setSearchOpen(false); setSearch(''); }
    };
    window.addEventListener('popstate',onPop); window.addEventListener('keydown',onKey,true);
    return ()=>{window.removeEventListener('popstate',onPop);window.removeEventListener('keydown',onKey,true)};
  }, []);

  useEffect(()=>{document.documentElement.dataset.theme=theme;try{localStorage.setItem('homebot-theme',theme)}catch{}},[theme]);
  useEffect(()=>{
    setNavChildren({}); setNavExpanded({});
    fetch(`/api/files?path=&hidden=${hidden}`,{cache:'no-store'}).then(r=>r.json()).then(data=>setRootEntries(data.entries||[])).catch(()=>setRootEntries([]));
  },[hidden]);
  useEffect(()=>{
    if(search.trim().length<2){setResults([]);setSearching(false);return}
    const controller=new AbortController();const timer=setTimeout(async()=>{setSearching(true);try{const r=await fetch(`/api/search?q=${encodeURIComponent(search.trim())}`,{signal:controller.signal});const data=await r.json();setResults(data.results||[])}catch(e){if(e.name!=='AbortError')setResults([])}finally{setSearching(false)}},220);
    return()=>{clearTimeout(timer);controller.abort()}
  },[search]);

  const sessionHits = useMemo(()=>sessions.filter(s=>s.name.toLowerCase().includes(search.trim().toLowerCase())).slice(0,5),[sessions,search]);

  const showToast = useCallback((message) => { setToast(message); setTimeout(()=>setToast(''),1800); }, []);
  async function logout() { await fetch('/api/auth/logout',{method:'POST'}); router.refresh(); }
  function choose(result) { setSearchOpen(false);setSearch('');setResults([]);navigate(result.kind==='folder'?{path:result.path}:{file:result.path}); }
  function opened(filePath) {
    setRecent((old) => { const next = [filePath, ...old.filter((item)=>item!==filePath)].slice(0,5); try { localStorage.setItem('homebot-recent', JSON.stringify(next)); } catch {} return next; });
  }
  async function toggleNavFolder(folderPath) {
    if(navExpanded[folderPath]){setNavExpanded(old=>({...old,[folderPath]:false}));return}
    if(!navChildren[folderPath]){
      try{const response=await fetch(`/api/files?path=${encodeURIComponent(folderPath)}&hidden=${hidden}`,{cache:'no-store'});const data=await response.json();if(!response.ok)throw new Error(data.error);setNavChildren(old=>({...old,[folderPath]:data.entries||[]}))}catch(e){showToast(e.message||'Could not expand folder');return}
    }
    setNavExpanded(old=>({...old,[folderPath]:true}));
  }

  const term = route?.term || '';
  const sid = route?.s || '';
  const past = route?.chat || '';
  const gone = useCallback((name) => { showToast(`Session ${name} ended`); navigate({ term: '' }, { replace: true }); }, [navigate, showToast]);
  // closed from somewhere else: it was in the list and no longer is
  useEffect(() => {
    if (!loaded || error) return;
    const listed = sessions.some((s) => s.name === term);
    if (term && !listed && seen.current.has(term)) { seen.current.delete(term); gone(term); }
    sessions.forEach((s) => seen.current.add(s.name));
  }, [sessions, loaded, error, term, gone]);

  useEffect(() => { if (term && tabs) setTabs((old) => addTab(old, term)); }, [term, tabs === null]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (tabs) try { localStorage.setItem('homebot-tabs', JSON.stringify(tabs)); } catch {} }, [tabs]);
  // tabs of sessions that no longer exist
  useEffect(() => {
    if (!loaded || error || !tabs) return;
    const live = tabs.filter((name) => name === term || sessions.some((s) => s.name === name));
    if (live.length !== tabs.length) setTabs(live);
  }, [sessions]); // eslint-disable-line react-hooks/exhaustive-deps
  const shutTab = (name) => { const r = closeTab(tabs, name, term); setTabs(r.tabs); if (name === term) navigate({ term: r.next }); };
  // Alt+1..9 jumps to a tab, Alt+[ and Alt+] step through them, from inside the terminal too (as in tmuxlab)
  useEffect(() => {
    if (!term || !tabs) return;
    const onKey = (e) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      const i = tabs.indexOf(term), n = tabs.length;
      const to = /^Digit[1-9]$/.test(e.code) ? tabs[Number(e.code.slice(5)) - 1] : e.code === 'BracketRight' ? tabs[(i + 1) % n] : e.code === 'BracketLeft' ? tabs[(i - 1 + n) % n] : null;
      if (to) { e.preventDefault(); e.stopPropagation(); openSession(to); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [term, tabs, openSession]);
  const { notices, dismiss, ...agentList } = useAgents({ sessions, chats: workspace.sessions, loaded: loaded || workspace.loaded, term: term || sid, onOpen: openAgent });

  if (!route) return <div className="reader-shell"/>;
  const { file } = route;
  const path = route.path || '';
  const side = term || sid || past; // what sits beside the files
  const showFiles = !side || route.path !== null || Boolean(file);
  const chatSession = workspace.sessions.find((s) => s.id === sid);
  const { projects } = workspace;
  const currentFolder = file ? parentOf(file) : path;
  const hereOnDisk = hostPath(hostRoot, currentFolder);
  const browse = (cwd) => { const rel = relOf(hostRoot, cwd); if (rel === null) showToast('That folder is outside the library'); else navigate({ path: rel }); };
  async function startChat(provider, cwd, project) {
    try {
      const { session } = await agentApi('sessions', { provider, cwd, project: project || '' });
      await workspace.refresh();
      openChat(session.id);
    } catch (e) { showToast(e.message); }
  }
  async function reopen() {
    try { const { session } = await agentApi('sessions', { chat: past }); await workspace.refresh(); openChat(session.id); }
    catch (e) { showToast(e.message); }
  }

  function renderLibraryEntry(item,depth=0){
    if(item.kind==='folder'){
      const isOpen=Boolean(navExpanded[item.path]);
      return <div className="library-tree-node" key={item.path}><div className={`library-tree-row ${showFiles&&(currentFolder===item.path||currentFolder.startsWith(item.path+'/'))?'nav-current':''}`} style={{'--depth':`${depth*12}px`}}><button className="library-entry-button" onClick={()=>navigate({path:item.path})} title={item.path}><Folder size={15}/><span>{item.name}</span></button><button className="tree-expand" onClick={()=>toggleNavFolder(item.path)} title={isOpen?'Collapse folder':'Expand folder'}>{isOpen?<ChevronDown size={13}/>:<ChevronRight size={13}/>}</button></div>{isOpen&&(navChildren[item.path]||[]).map(child=>renderLibraryEntry(child,depth+1))}</div>;
    }
    const Icon=FILE_ICON[item.kind]||File;
    return <button key={item.path} className={`library-file-link ${file===item.path?'file-link-active':''}`} style={{'--depth':`${depth*12}px`}} onClick={()=>navigate({file:item.path})} title={item.path}><Icon size={14}/><span>{item.name}</span></button>;
  }

  return <div className="reader-shell" data-theme={theme}>
    <header className="topbar">
      <button className={`mobile-menu icon-button ${agentList.waiting?'needs-you':''}`} aria-label={agentList.waiting?'Toggle navigation: an agent needs you':'Toggle navigation'} onClick={()=>setMobileNav(!mobileNav)}><Menu size={19}/></button>
      <button className="brand-lockup" onClick={goHome}><span className="brand-mark"><GalleryVerticalEnd size={18}/></span><span className="brand-title">homebot<span>library</span></span></button>
      <div className="topbar-divider"/>
      <div className="global-search-wrap">
        <Search size={17}/><input ref={searchRef} value={search} onFocus={()=>setSearchOpen(true)} onChange={e=>{setSearch(e.target.value);setSearchOpen(true)}} placeholder="Search your library…" aria-label="Search your files"/>
        {search?<button className="search-clear" onClick={()=>{setSearch('');setResults([]);searchRef.current?.focus()}} aria-label="Clear search"><X size={15}/></button>:<kbd><Command size={11}/> K</kbd>}
        {searchOpen&&search.trim().length>1&&<div className="search-popover"><div className="popover-head"><span>{searching?'SEARCHING…':`${results.length}${results.length===120?'+':''} MATCHES`}</span><button onClick={()=>setSearchOpen(false)}><X size={14}/></button></div>{sessionHits.map(s=><button className="search-result" key={'s:'+s.name} onClick={()=>{setSearchOpen(false);setSearch('');openSession(s.name)}}><span className="file-icon folder"><SquareTerminal size={16}/></span><span className="result-copy"><b>{s.name}</b><small>Terminal session</small></span><ArrowRight size={14}/></button>)}{results.length?results.slice(0,12).map(item=>{const Icon=item.kind==='folder'?Folder:(FILE_ICON[item.kind]||File);return <button className="search-result" key={item.path} onClick={()=>choose(item)}><span className={`file-icon ${item.kind}`}><Icon size={16}/></span><span className="result-copy"><b>{item.name}</b><small>{item.path}</small></span><ArrowRight size={14}/></button>}):sessionHits.length?null:<div className="search-empty">{searching?'Finding matching files…':'No matching files found.'}</div>}<div className="popover-foot">Searches names across your library <span>ESC to close</span></div></div>}
      </div>
      <div className="topbar-spacer"/>
      <LoginStatus/>
      <button className="icon-button theme-toggle" title={theme==='light'?'Switch to dark theme':'Switch to light theme'} onClick={()=>setTheme(theme==='light'?'dark':'light')}>{theme==='light'?<Moon size={17}/>:<Sun size={17}/>}</button>
      <button className="icon-button logout-button" title="Lock library" onClick={logout}><LogOut size={17}/></button>
      <div className="avatar">W</div>
    </header>

    <div className={`app-body ${sidebarOpen?'':'app-body-collapsed'}`}>
      <aside className={`sidebar ${sidebarOpen?'':'sidebar-collapsed'} ${mobileNav?'mobile-open':''}`}>
        <div className="sidebar-topline"><span>YOUR WORKSPACE</span><button className="icon-button sidebar-collapse" onClick={()=>setSidebarOpen(!sidebarOpen)} title={sidebarOpen?'Collapse sidebar':'Expand sidebar'}>{sidebarOpen?<PanelLeftClose size={16}/>:<PanelLeftOpen size={16}/>}</button></div>
        <button className={`nav-link ${!side&&!path&&!file?'nav-active':''}`} onClick={goHome}><Home size={17}/><span>All files</span></button>
        <button className="nav-link" onClick={()=>setProjectDialog({cwd:hereOnDisk})}><FolderPlus size={17}/><span>New project</span></button>
        <button className="nav-link" onClick={openSearch}><Search size={17}/><span>Search</span><kbd>/</kbd></button>
        <ProjectList workspace={workspace} terminals={{sessions,error}} notify={agentList} activeChat={sid} activeTerm={term} folder={showFiles?hereOnDisk:''}
          onFolder={browse} onStart={(provider,p)=>startChat(provider,p.cwd||hereOnDisk,p.id)} onTerminal={(p)=>setDialog({type:'new',cwd:p.cwd||hereOnDisk,project:p.id})}
          onOpenChat={openChat} onEditChat={setChatDialog} onOpenTerm={openSession} onGo={openAgent} onEditTerm={setDialog} onEditProject={setProjectDialog}/>
        <PastChats openChats={new Set(workspace.sessions.map((s)=>s.chat))} active={past} onOpen={openPast}/>
        <div className="side-section"><div className="section-label"><span>LIBRARY</span><span className="count-pill">{rootEntries?.length??0}</span></div>
          {rootEntries===null?<div className="skeleton-nav"><i/><i/><i/></div>:rootEntries.length?rootEntries.map(item=>renderLibraryEntry(item)):<div className="library-empty">No viewable files found.</div>}
        </div>
        <div className="side-section recent-section"><div className="section-label"><span>RECENTLY OPENED</span><BookOpenText size={13}/></div>
          {recent.length?recent.slice(0,5).map(item=><button key={item} className="recent-link" onClick={()=>navigate({file:item})}><span className="recent-mark"><FileText size={14}/></span><span><b>{item.split('/').pop()}</b><small>{parentOf(item)||'Library'}</small></span></button>):<div className="recent-empty">Files you open will appear here.</div>}
        </div>
        <div className="sidebar-bottom"><div className="storage-card"><div className="storage-icon"><ShieldCheck size={17}/></div><div><b>Your space is private</b><small>Files stay on this server</small></div><span className="storage-status"/></div><div className="sidebar-version">HOME BOT <span>•</span> PERSONAL LIBRARY</div></div>
      </aside>

      <main ref={mainRef} className={`main-pane ${term?'has-term':''} ${sid||past?'has-term has-chat':''}`} style={{'--split':`${split}%`}}>
        {showFiles&&<div className={side?'split-files':'files-only'} key="files">
          <Files path={path} filePath={file} hidden={hidden} theme={theme} onNavigate={navigate} onToggleHidden={()=>setHidden(h=>!h)} onSearch={openSearch} onOpened={opened} toast={showToast}
            actions={(folder)=>{const cwd=hostPath(hostRoot,folder);const holder=projectFor(projects,cwd)?.id;return <>
              <button className="here-button" onClick={()=>startChat('claude',cwd,holder)} aria-label="Open Claude here" title="Open Claude here"><Bot size={14}/><span>Claude</span></button>
              <button className="here-button" onClick={()=>startChat('codex',cwd,holder)} aria-label="Open Codex here" title="Open Codex here"><Code2 size={14}/><span>Codex</span></button>
              <button className="here-button" onClick={()=>setDialog({type:'new',cwd,project:holder})} aria-label="Open terminal here" title="Open terminal here"><SquareTerminal size={14}/><span>Terminal</span></button>
              {!projects.some((p)=>p.cwd===cwd)&&<button className="here-button" onClick={()=>setProjectDialog({cwd})} aria-label="Make this folder a project" title="Make this folder a project"><FolderPlus size={14}/><span>Add project</span></button>}
            </>;}}/>
        </div>}
        {side&&showFiles&&<div key="divider" className="split-divider" role="separator" aria-orientation="vertical" aria-label={term?'Resize files and terminal':'Resize files and chat'} aria-valuenow={Math.round(split)} aria-valuemin={25} aria-valuemax={75} tabIndex={0}
          onKeyDown={(e)=>{if(e.key==='ArrowLeft')resize(split-2);if(e.key==='ArrowRight')resize(split+2)}}
          onPointerDown={(e)=>e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={(e)=>{if(!e.currentTarget.hasPointerCapture(e.pointerId))return;const box=mainRef.current.getBoundingClientRect();resize((e.clientX-box.left)/box.width*100)}}/>}
        {sid&&!chatSession&&<section className="chat-pane" key="gone"><div className="chat-empty">{workspace.loaded?<><b>That session is closed.</b><button className="chat-start" onClick={()=>navigate({s:''},{replace:true})}>Back to files</button></>:<div className="skeleton-nav"><i/><i/></div>}</div></section>}
        {(chatSession||past)&&<ChatPane key={sid||past} session={chatSession||null} chatId={past} hostRoot={hostRoot} refresh={workspace.refresh} onReopen={reopen}
          onOpenFile={(rel)=>navigate({file:rel})} onBack={()=>navigate({s:'',chat:'',...(showFiles?{}:{path:currentFolder})})}
          onShowFiles={showFiles?null:()=>navigate({path:(chatSession&&relOf(hostRoot,chatSession.cwd))||''})}/>}
        {term&&<TerminalPane key={term} session={term} data={sessions.find((s)=>s.name===term)||null} refresh={refresh}
          sessions={sessions} tabs={addTab(tabs||[],term)} onSwitch={openSession} onCloseTab={shutTab}
          goto={goto?.session===term?goto:null} onWent={()=>setGoto(null)} onGone={()=>gone(term)} toast={showToast}
          onShowFiles={()=>navigate({term:'',...(showFiles?{}:{path:currentFolder})})}
          onFullWidth={showFiles?()=>navigate({path:null,file:''}):null}/>}
      </main>
    </div>
    <ChatDialog dialog={chatDialog} projects={projects} onDone={(result)=>{
      setChatDialog(null); if(!result)return; workspace.refresh();
      if(result.closed&&result.closed===sid)navigate({s:''},{replace:true});
    }}/>
    <ProjectDialog dialog={projectDialog} projects={projects} hostRoot={hostRoot} onDone={async(result)=>{
      setProjectDialog(null); if(!result)return; await workspace.refresh();
      if(result.made){showToast(`Project ${result.made.label} added`);browse(result.made.cwd);}
    }}/>
    <SessionDialog dialog={dialog} hostRoot={hostRoot} projects={projects} onDone={(result)=>{
      setDialog(null); if(!result)return; refresh();
      if(result.type==='new')openSession(result.name);
      if(result.type==='rename')setTabs((old)=>old.map((t)=>t===result.from?result.name:t));
      if(result.type==='close')setTabs((old)=>old.filter((t)=>t!==result.from));
      if(result.type==='rename'&&term===result.from)navigate({term:result.name},{replace:true});
      if(result.type==='close'&&term===result.from)navigate({term:''},{replace:true});
    }}/>
    <Notices notices={notices} onOpen={openAgent} onDismiss={dismiss}/>
    {toast&&<div className="toast"><span><Check size={14}/></span>{toast}</div>}
  </div>;
}
