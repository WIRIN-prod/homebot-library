'use client';

// The frame around Files and Terminal: top bar, sidebar, search and the address bar (?path= ?file= ?term=).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRight, BookOpenText, Check, ChevronDown, ChevronRight, Command, FileText, Folder, GalleryVerticalEnd, Home,
  LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Plus, Search, ShieldCheck, SquareTerminal, Sun, X, File,
} from 'lucide-react';
import Files, { FILE_ICON, parentOf } from './files';
import TerminalPane from './terminal-pane';
import { SessionDialog, SessionList, useSessions } from './sessions';

function LoginStatus() { return <span className="safe-status"><span className="status-pip"/> PRIVATE SESSION</span>; }

const readRoute = () => { const q = new URLSearchParams(location.search); return { path: q.get('path') || '', file: q.get('file') || '', term: q.get('term') || '' }; };
const toUrl = ({ path, file, term }) => {
  const q = new URLSearchParams(Object.entries({ path: file ? '' : path, file, term }).filter(([, v]) => v)).toString();
  return q ? `/?${q}` : '/';
};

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
  const { sessions, loaded, error, refresh } = useSessions();

  // changes keeps what it does not name; a file or folder replaces the terminal, a terminal keeps the place in the library
  const navigate = useCallback((changes, { replace = false } = {}) => {
    const next = { ...readRoute(), ...changes };
    if ('path' in changes || 'file' in changes) { next.path = changes.path || ''; next.file = changes.file || ''; next.term = changes.term || ''; }
    history[replace ? 'replaceState' : 'pushState']({}, '', toUrl(next));
    setRoute(next); setMobileNav(false);
  }, []);
  const openSession = useCallback((name) => navigate({ term: name }), [navigate]);
  const openSearch = () => { setSearchOpen(true); setTimeout(()=>searchRef.current?.focus(),20); };

  useEffect(() => {
    try { setTheme(localStorage.getItem('homebot-theme') || 'light'); setRecent(JSON.parse(localStorage.getItem('homebot-recent')||'[]')); } catch {}
    setRoute(readRoute());
    const onPop = () => setRoute(readRoute());
    const onKey = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase()==='k') { event.preventDefault(); openSearch(); }
      if (event.key==='/' && !['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)) { event.preventDefault(); setSearchOpen(true); searchRef.current?.focus(); }
      if (event.key==='Escape') { setSearchOpen(false); setSearch(''); }
    };
    window.addEventListener('popstate',onPop); window.addEventListener('keydown',onKey);
    return ()=>{window.removeEventListener('popstate',onPop);window.removeEventListener('keydown',onKey)};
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

  if (!route) return <div className="reader-shell"/>;
  const { path, file, term } = route;
  const currentFolder = file ? parentOf(file) : path;

  function renderLibraryEntry(item,depth=0){
    if(item.kind==='folder'){
      const isOpen=Boolean(navExpanded[item.path]);
      return <div className="library-tree-node" key={item.path}><div className={`library-tree-row ${!term&&(currentFolder===item.path||currentFolder.startsWith(item.path+'/'))?'nav-current':''}`} style={{'--depth':`${depth*12}px`}}><button className="library-entry-button" onClick={()=>navigate({path:item.path})} title={item.path}><Folder size={15}/><span>{item.name}</span></button><button className="tree-expand" onClick={()=>toggleNavFolder(item.path)} title={isOpen?'Collapse folder':'Expand folder'}>{isOpen?<ChevronDown size={13}/>:<ChevronRight size={13}/>}</button></div>{isOpen&&(navChildren[item.path]||[]).map(child=>renderLibraryEntry(child,depth+1))}</div>;
    }
    const Icon=FILE_ICON[item.kind]||File;
    return <button key={item.path} className={`library-file-link ${file===item.path?'file-link-active':''}`} style={{'--depth':`${depth*12}px`}} onClick={()=>navigate({file:item.path})} title={item.path}><Icon size={14}/><span>{item.name}</span></button>;
  }
  const latestSession = [...sessions].sort((a,b)=>b.activity-a.activity)[0];

  return <div className="reader-shell" data-theme={theme}>
    <header className="topbar">
      <button className="mobile-menu icon-button" aria-label="Toggle navigation" onClick={()=>setMobileNav(!mobileNav)}><Menu size={19}/></button>
      <button className="brand-lockup" onClick={()=>navigate({path:''})}><span className="brand-mark"><GalleryVerticalEnd size={18}/></span><span className="brand-title">homebot<span>library</span></span></button>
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
        <button className={`nav-link ${!term&&!path&&!file?'nav-active':''}`} onClick={()=>navigate({path:''})}><Home size={17}/><span>All files</span></button>
        <button className={`nav-link ${term?'nav-active':''}`} onClick={()=>latestSession?openSession(latestSession.name):setDialog({type:'new'})}><SquareTerminal size={17}/><span>Terminal</span></button>
        <button className="nav-link" onClick={openSearch}><Search size={17}/><span>Search</span><kbd>/</kbd></button>
        <div className="side-section"><div className="section-label"><span>SESSIONS</span><button className="section-add" onClick={()=>setDialog({type:'new'})} aria-label="New session" title="New session"><Plus size={14}/></button></div>
          <SessionList sessions={sessions} loaded={loaded} error={error} active={term} onOpen={openSession} onRename={(name)=>setDialog({type:'rename',name})} onClose={(name)=>setDialog({type:'close',name})}/>
        </div>
        <div className="side-section"><div className="section-label"><span>LIBRARY</span><span className="count-pill">{rootEntries?.length??0}</span></div>
          {rootEntries===null?<div className="skeleton-nav"><i/><i/><i/></div>:rootEntries.length?rootEntries.map(item=>renderLibraryEntry(item)):<div className="library-empty">No viewable files found.</div>}
        </div>
        <div className="side-section recent-section"><div className="section-label"><span>RECENTLY OPENED</span><BookOpenText size={13}/></div>
          {recent.length?recent.slice(0,5).map(item=><button key={item} className="recent-link" onClick={()=>navigate({file:item})}><span className="recent-mark"><FileText size={14}/></span><span><b>{item.split('/').pop()}</b><small>{parentOf(item)||'Library'}</small></span></button>):<div className="recent-empty">Files you open will appear here.</div>}
        </div>
        <div className="sidebar-bottom"><div className="storage-card"><div className="storage-icon"><ShieldCheck size={17}/></div><div><b>Your space is private</b><small>Files stay on this server</small></div><span className="storage-status"/></div><div className="sidebar-version">HOME BOT <span>•</span> PERSONAL LIBRARY</div></div>
      </aside>

      <main className={`main-pane ${term?'has-term':''}`}>
        {term
          ?<TerminalPane key={term} session={term} data={sessions.find((s)=>s.name===term)||null} refresh={refresh} onGone={()=>{showToast(`Session ${term} ended`);navigate({term:''},{replace:true})}} toast={showToast}/>
          :<Files path={path} filePath={file} hidden={hidden} theme={theme} onNavigate={navigate} onToggleHidden={()=>setHidden(h=>!h)} onSearch={openSearch} onOpened={opened} toast={showToast}/>}
      </main>
    </div>
    <SessionDialog dialog={dialog} hostRoot={hostRoot} onDone={(result)=>{
      setDialog(null); if(!result)return; refresh();
      if(result.type==='new')openSession(result.name);
      if(result.type==='rename'&&term===result.from)navigate({term:result.name},{replace:true});
      if(result.type==='close'&&term===result.from)navigate({term:''},{replace:true});
    }}/>
    {toast&&<div className="toast"><span><Check size={14}/></span>{toast}</div>}
  </div>;
}
