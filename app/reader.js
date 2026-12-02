'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import hljs from 'highlight.js';
import {
  ArrowDownToLine, ArrowLeft, ArrowRight, BookOpenText, Check, ChevronDown,
  ChevronRight, ChevronsUpDown, Code2, Command, Copy, FileCode2, FileImage,
  File, FileText, Folder, FolderOpen, FolderTree, GalleryVerticalEnd, Home,
  LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Search, ShieldCheck,
  Sparkles, Sun, X,
} from 'lucide-react';
import TerminalPane from './ui/terminal-pane';
import { useSessions } from './ui/sessions';

const FILE_ICON = { markdown: FileText, code: FileCode2, image: FileImage, file: File };
const langByExt = {
  '.js':'javascript','.jsx':'javascript','.mjs':'javascript','.cjs':'javascript','.ts':'typescript','.tsx':'tsx','.py':'python','.go':'go','.rs':'rust','.java':'java','.kt':'kotlin','.c':'c','.h':'c','.cpp':'cpp','.cc':'cpp','.hpp':'cpp','.cs':'csharp','.php':'php','.rb':'ruby','.swift':'swift','.sh':'bash','.bash':'bash','.zsh':'bash','.ps1':'powershell','.html':'xml','.htm':'xml','.css':'css','.scss':'scss','.json':'json','.jsonc':'json','.json5':'json','.yaml':'yaml','.yml':'yaml','.toml':'ini','.xml':'xml','.sql':'sql','.graphql':'graphql','.vue':'xml','.svelte':'xml','.astro':'xml','.diff':'diff','.patch':'diff','.md':'markdown','.mdx':'markdown','.rst':'plaintext','.txt':'plaintext','.log':'plaintext','.dockerfile':'dockerfile'
};

function niceBytes(value) {
  if (value == null) return '—';
  if (value < 1024) return `${value} B`;
  const units = ['KB','MB','GB']; let size = value / 1024, i = 0;
  while (size >= 1024 && i < units.length - 1) { size /= 1024; i += 1; }
  return `${size.toFixed(size < 10 ? 1 : 0)} ${units[i]}`;
}
function ext(name) { const i = name.lastIndexOf('.'); return i > 0 ? name.slice(i).toLowerCase() : name.toLowerCase(); }
function titleCase(value) { return value.split(/[-_ ]+/).filter(Boolean).map(x=>x[0]?.toUpperCase()+x.slice(1)).join(' '); }
function parentOf(value) { const i=value.lastIndexOf('/'); return i<0?'':value.slice(0,i); }
function fileUrl(path) { return `/api/read?path=${encodeURIComponent(path)}`; }

function CodeViewer({ content, filename }) {
  const highlighted = useMemo(() => {
    try {
      const lang = langByExt[ext(filename)];
      if (lang && lang !== 'plaintext' && hljs.getLanguage(lang)) return hljs.highlight(content, { language: lang, ignoreIllegals: true }).value;
      return hljs.highlightAuto(content.slice(0, 350_000)).value + (content.length > 350_000 ? '\n<span class="hljs-comment">… remaining content omitted from highlighting</span>' : '');
    } catch { return content.replace(/[&<>"']/g, ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])); }
  }, [content, filename]);
  return <pre className="source-code"><code className="hljs" dangerouslySetInnerHTML={{ __html: highlighted }}/></pre>;
}

function MermaidBlock({ source, theme }) {
  const node = useRef(null);
  const rawId = useId();
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    setError('');
    (async () => {
      try {
        const { default: mermaid } = await import('mermaid');
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          suppressErrorRendering: true,
          theme: theme === 'dark' ? 'dark' : 'neutral',
          flowchart: { htmlLabels: false, useMaxWidth: true },
          sequence: { useMaxWidth: true },
        });
        const id = `homebot-diagram-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
        const rendered = await mermaid.render(id, source);
        if (!cancelled && node.current) node.current.innerHTML = rendered.svg;
      } catch (e) { if (!cancelled) setError(e.message || 'This diagram could not be rendered.'); }
    })();
    return () => { cancelled = true; if (node.current) node.current.replaceChildren(); };
  }, [source, theme, rawId]);
  return <div className="mermaid-wrap">{error?<><div className="mermaid-error">Diagram source could not be rendered: {error}</div><CodeViewer content={source} filename="diagram.mmd"/></>:<div ref={node} className="mermaid-diagram"/>}</div>;
}

function parseDelimited(source, delimiter) {
  const rows=[];let row=[],cell='',quoted=false;
  for(let i=0;i<source.length;i++){
    const ch=source[i];
    if(quoted){if(ch==='"'&&source[i+1]==='"'){cell+='"';i++}else if(ch==='"')quoted=false;else cell+=ch;continue}
    if(ch==='"'&&cell===''){quoted=true;continue}
    if(ch===delimiter){row.push(cell);cell='';continue}
    if(ch==='\n'||ch==='\r'){if(ch==='\r'&&source[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell='';continue}
    cell+=ch;
  }
  if(cell||row.length){row.push(cell);rows.push(row)}
  return rows.slice(0,1501).map(line=>line.slice(0,100));
}

function UniversalViewer({ file }) {
  const extension=ext(file.name);
  const raw=`/api/raw?path=${encodeURIComponent(file.path)}`;
  if(extension==='.pdf') return <iframe className="embedded-file-viewer pdf-viewer" src={raw} title={file.name}/>
  if(['.mp4','.m4v','.webm','.mov','.ogv'].includes(extension)) return <div className="media-viewer"><video src={raw} controls preload="metadata"/></div>;
  if(['.mp3','.m4a','.wav','.ogg','.oga','.flac','.aac','.opus'].includes(extension)) return <div className="audio-viewer"><div className="audio-art"><BookOpenText size={31}/></div><div><b>{file.name}</b><span>{niceBytes(file.size)} · Audio</span></div><audio src={raw} controls preload="metadata"/></div>;
  if(['.html','.htm'].includes(extension)) return <iframe className="embedded-file-viewer html-viewer" src={raw} title={file.name} sandbox=""/>;
  if(['.csv','.tsv'].includes(extension)) {
    const rows=parseDelimited(file.content,extension==='.tsv'?'\t':',');
    return <div className="csv-viewer"><div className="csv-caption">{Math.max(0,rows.length-1)} rows · {rows[0]?.length||0} columns</div><div className="csv-scroll"><table><thead><tr>{(rows[0]||[]).map((value,index)=><th key={index}>{value||`Column ${index+1}`}</th>)}</tr></thead><tbody>{rows.slice(1,1501).map((line,row)=><tr key={row}>{(rows[0]||[]).map((_,column)=><td key={column}>{line[column]||''}</td>)}</tr>)}</tbody></table></div></div>;
  }
  return <div className="generic-file-viewer"><div className="generic-file-icon"><File size={28}/></div><div className="generic-file-kind">{extension==='.docx'||extension==='.xlsx'||extension==='.pptx'?'OFFICE DOCUMENT':'FILE'}</div><h3>{file.name}</h3><p>{niceBytes(file.size)} · This format is available to download.</p><a href={raw} download={file.name}><ArrowDownToLine size={16}/> Download file</a></div>;
}

function Preview({ file, onOpenFile, theme }) {
  const base = parentOf(file.path);
  const toRootPath = (value) => {
    try {
      const url = new URL(value, `https://local.invalid/${base ? `${base}/` : ''}`);
      return decodeURIComponent(url.pathname.replace(/^\/+/, ''));
    } catch { return value; }
  };
  return <div className="markdown-body"><ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]} components={{
    a({ href = '', children, ...props }) {
      if (href.startsWith('#')) return <a href={href} {...props}>{children}</a>;
      if (/^(https?:|mailto:)/i.test(href)) return <a href={href} target="_blank" rel="noreferrer" {...props}>{children}</a>;
      const target = toRootPath(href.split('#')[0]);
      const fileLike = /\.[a-z\d]{1,12}$/i.test(target) || /(^|\/)(README|LICENSE|Dockerfile|Makefile)$/i.test(target);
      if (fileLike) return <a href="#" onClick={(event)=>{event.preventDefault();onOpenFile(target)}} {...props}>{children}</a>;
      return <a href="#" onClick={(event)=>{event.preventDefault();onOpenFile(target,true)}} {...props}>{children}</a>;
    },
    img({ src = '', alt = '', ...props }) {
      if (/^(https?:|data:)/i.test(src)) return <img src={src} alt={alt} loading="lazy" {...props}/>;
      const target = toRootPath(src);
      return <img src={`/api/asset?path=${encodeURIComponent(target)}`} alt={alt} loading="lazy" {...props}/>;
    },
    table({children,...props}){return <div className="table-wrap"><table {...props}>{children}</table></div>},
    pre({children,...props}){const child=Array.isArray(children)?children[0]:children;const classes=child?.props?.className||'';if(/language-mermaid/.test(classes)){const source=String(child.props.children||'').replace(/\n$/,'');return <MermaidBlock source={source} theme={theme}/>};return <pre {...props}>{children}</pre>},
  }}>{file.content}</ReactMarkdown></div>;
}

function LoginStatus() { return <span className="safe-status"><span className="status-pip"/> PRIVATE SESSION</span>; }

export default function Reader() {
  const router = useRouter();
  const searchRef = useRef(null);
  const [path, setPath] = useState('');
  const [entries, setEntries] = useState([]);
  const [rootEntries, setRootEntries] = useState([]);
  const [navExpanded, setNavExpanded] = useState({});
  const [navChildren, setNavChildren] = useState({});
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [sourceMode, setSourceMode] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileNav, setMobileNav] = useState(false);
  const [theme, setTheme] = useState('light');
  const [recent, setRecent] = useState([]);
  const [toast, setToast] = useState('');
  const [filter, setFilter] = useState('');
  const [term, setTerm] = useState('');
  const { sessions, refresh } = useSessions();

  const loadFolder = useCallback(async (nextPath = '', push = true, nextHidden = hidden) => {
    setLoading(true); setError(''); setFile(null); setPath(nextPath); setFilter(''); setMobileNav(false);
    try {
      const response = await fetch(`/api/files?path=${encodeURIComponent(nextPath)}&hidden=${nextHidden}`, { cache: 'no-store' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Could not open this folder.');
      setEntries(body.entries || []);
      if (!nextPath) setRootEntries(body.entries || []);
      if (push) history.pushState({ path: nextPath }, '', nextPath ? `/?path=${encodeURIComponent(nextPath)}` : '/');
    } catch (e) { setError(e.message); setEntries([]); }
    finally { setLoading(false); }
  }, [hidden]);

  const openFile = useCallback(async (nextPath, push = true) => {
    if (!nextPath) return;
    setLoading(true); setError(''); setSourceMode(false); setMobileNav(false);
    try {
      const parent = parentOf(nextPath);
      const listing = await fetch(`/api/files?path=${encodeURIComponent(parent)}&hidden=${hidden}`, { cache: 'no-store' });
      const dir = await listing.json();
      if (!listing.ok) throw new Error(dir.error || 'Could not open this folder.');
      const meta = (dir.entries||[]).find((entry)=>entry.path===nextPath);
      if (!meta || meta.kind==='folder') throw new Error('Could not find this file.');
      const extension = ext(nextPath);
      const browserViewed = meta.kind==='image' || ['.pdf','.mp4','.m4v','.webm','.mov','.ogv','.mp3','.m4a','.wav','.ogg','.oga','.flac','.aac','.opus','.html','.htm','.docx','.xlsx','.pptx'].includes(extension);
      let opened = {...meta,content:''};
      if (!browserViewed && ['markdown','code'].includes(meta.kind)) {
        const response = await fetch(fileUrl(nextPath), { cache: 'no-store' });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || 'Could not open this file.');
        opened = body;
      }
      setFile(opened); setPath(parent); setEntries(dir.entries || []);
      if (!parent) setRootEntries(dir.entries || []);
      if (push) history.pushState({ file: nextPath }, '', `/?file=${encodeURIComponent(nextPath)}`);
      setRecent((old) => [nextPath, ...old.filter((item)=>item!==nextPath)].slice(0,5));
      try { localStorage.setItem('homebot-recent', JSON.stringify([nextPath, ...JSON.parse(localStorage.getItem('homebot-recent')||'[]').filter((item)=>item!==nextPath)].slice(0,5))); } catch {}
    } catch (e) { setError(e.message); setFile(null); }
    finally { setLoading(false); }
  }, [hidden]);

  useEffect(() => {
    try { setTheme(localStorage.getItem('homebot-theme') || 'light'); setRecent(JSON.parse(localStorage.getItem('homebot-recent')||'[]')); } catch {}
    const params = new URLSearchParams(location.search);
    setTerm(params.get('term') || '');
    if (params.has('file')) openFile(params.get('file'), false);
    else loadFolder(params.get('path') || '', false);
    const onPop = () => {
      const query = new URLSearchParams(location.search);
      if (query.has('file')) openFile(query.get('file'), false);
      else loadFolder(query.get('path') || '', false);
    };
    const onKey = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase()==='k') { event.preventDefault(); setSearchOpen(true); setTimeout(()=>searchRef.current?.focus(),20); }
      if (event.key==='/' && !['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)) { event.preventDefault(); setSearchOpen(true); searchRef.current?.focus(); }
      if (event.key==='Escape') { setSearchOpen(false); setSearch(''); }
    };
    window.addEventListener('popstate',onPop); window.addEventListener('keydown',onKey);
    return ()=>{window.removeEventListener('popstate',onPop);window.removeEventListener('keydown',onKey)};
  }, [loadFolder, openFile]);

  useEffect(()=>{document.documentElement.dataset.theme=theme;try{localStorage.setItem('homebot-theme',theme)}catch{}},[theme]);
  useEffect(()=>{
    if(search.trim().length<2){setResults([]);setSearching(false);return}
    const controller=new AbortController();const timer=setTimeout(async()=>{setSearching(true);try{const r=await fetch(`/api/search?q=${encodeURIComponent(search.trim())}`,{signal:controller.signal});const data=await r.json();setResults(data.results||[])}catch(e){if(e.name!=='AbortError')setResults([])}finally{setSearching(false)}},220);
    return()=>{clearTimeout(timer);controller.abort()}
  },[search]);

  const folders = useMemo(()=>rootEntries.filter(item=>item.kind==='folder'),[rootEntries]);
  const files = useMemo(()=>entries.filter(item=>item.kind!=='folder'),[entries]);
  const filteredEntries = useMemo(()=>entries.filter(item=>item.name.toLocaleLowerCase().includes(filter.toLocaleLowerCase())),[entries,filter]);
  const crumbs = path ? path.split('/').filter(Boolean) : [];
  const foldersWithDocs = folders.length;

  function showToast(message) { setToast(message); setTimeout(()=>setToast(''),1800); }
  async function copy(value, message='Copied to clipboard') { try { await navigator.clipboard.writeText(value); showToast(message); } catch { showToast('Clipboard unavailable'); } }
  async function logout() { await fetch('/api/auth/logout',{method:'POST'}); router.refresh(); }
  function choose(result) { setSearchOpen(false);setSearch('');setResults([]);setMobileNav(false);result.kind==='folder'?loadFolder(result.path):openFile(result.path); }
  function openLinked(target, folder=false) { folder?loadFolder(target):openFile(target); }
  function toggleHidden() { const next=!hidden;setHidden(next);setNavChildren({});loadFolder(path,true,next);if(path)fetch(`/api/files?path=&hidden=${next}`,{cache:'no-store'}).then(r=>r.json()).then(data=>setRootEntries(data.entries||[])).catch(()=>{}); }
  async function toggleNavFolder(folderPath) {
    const isOpen=Boolean(navExpanded[folderPath]);
    if(isOpen){setNavExpanded(old=>({...old,[folderPath]:false}));return}
    if(!navChildren[folderPath]){
      try{const response=await fetch(`/api/files?path=${encodeURIComponent(folderPath)}&hidden=${hidden}`,{cache:'no-store'});const data=await response.json();if(!response.ok)throw new Error(data.error);setNavChildren(old=>({...old,[folderPath]:data.entries||[]}))}catch(e){showToast(e.message||'Could not expand folder');return}
    }
    setNavExpanded(old=>({...old,[folderPath]:true}));
  }
  function renderLibraryEntry(item,depth=0){
    if(item.kind==='folder'){
      const isOpen=Boolean(navExpanded[item.path]);
      return <div className="library-tree-node" key={item.path}><div className={`library-tree-row ${path===item.path||path.startsWith(item.path+'/')?'nav-current':''}`} style={{'--depth':`${depth*12}px`}}><button className="library-entry-button" onClick={()=>loadFolder(item.path)} title={item.path}><Folder size={15}/><span>{item.name}</span></button><button className="tree-expand" onClick={()=>toggleNavFolder(item.path)} title={isOpen?'Collapse folder':'Expand folder'}>{isOpen?<ChevronDown size={13}/>:<ChevronRight size={13}/>}</button></div>{isOpen&&(navChildren[item.path]||[]).map(child=>renderLibraryEntry(child,depth+1))}</div>;
    }
    const Icon=FILE_ICON[item.kind]||File;
    return <button key={item.path} className={`library-file-link ${file?.path===item.path?'file-link-active':''}`} style={{'--depth':`${depth*12}px`}} onClick={()=>openFile(item.path)} title={item.path}><Icon size={14}/><span>{item.name}</span></button>;
  }
  function downloadCurrent() { if(!file)return;const a=document.createElement('a');if(file.kind==='markdown'||file.kind==='code'){a.href=URL.createObjectURL(new Blob([file.content],{type:'text/plain;charset=utf-8'}));setTimeout(()=>URL.revokeObjectURL(a.href),1000)}else a.href=`/api/raw?path=${encodeURIComponent(file.path)}`;a.download=file.name;a.click(); }

  return <div className="reader-shell" data-theme={theme}>
    <header className="topbar">
      <button className="mobile-menu icon-button" aria-label="Toggle navigation" onClick={()=>setMobileNav(!mobileNav)}><Menu size={19}/></button>
      <button className="brand-lockup" onClick={()=>loadFolder('')}><span className="brand-mark"><GalleryVerticalEnd size={18}/></span><span className="brand-title">homebot<span>library</span></span></button>
      <div className="topbar-divider"/>
      <div className="global-search-wrap">
        <Search size={17}/><input ref={searchRef} value={search} onFocus={()=>setSearchOpen(true)} onChange={e=>{setSearch(e.target.value);setSearchOpen(true)}} placeholder="Search your library…" aria-label="Search your files"/>
        {search?<button className="search-clear" onClick={()=>{setSearch('');setResults([]);searchRef.current?.focus()}} aria-label="Clear search"><X size={15}/></button>:<kbd><Command size={11}/> K</kbd>}
        {searchOpen&&search.trim().length>1&&<div className="search-popover"><div className="popover-head"><span>{searching?'SEARCHING…':`${results.length}${results.length===120?'+':''} MATCHES`}</span><button onClick={()=>setSearchOpen(false)}><X size={14}/></button></div>{results.length?results.slice(0,12).map(item=>{const Icon=item.kind==='folder'?Folder:(FILE_ICON[item.kind]||File);return <button className="search-result" key={item.path} onClick={()=>choose(item)}><span className={`file-icon ${item.kind}`}><Icon size={16}/></span><span className="result-copy"><b>{item.name}</b><small>{item.path}</small></span><ArrowRight size={14}/></button>}):<div className="search-empty">{searching?'Finding matching files…':'No matching files found.'}</div>}<div className="popover-foot">Searches names across your library <span>ESC to close</span></div></div>}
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
        <button className={`nav-link ${!path&&!file?'nav-active':''}`} onClick={()=>loadFolder('')}><Home size={17}/><span>All files</span><span className="nav-shortcut">⌘ 1</span></button>
        <button className="nav-link" onClick={()=>{setSearchOpen(true);setTimeout(()=>searchRef.current?.focus(),20)}}><Search size={17}/><span>Search</span><kbd>/</kbd></button>
        <div className="side-section"><div className="section-label"><span>LIBRARY</span><span className="count-pill">{rootEntries.length}</span></div>
          {loading&&rootEntries.length===0?<div className="skeleton-nav"><i/><i/><i/></div>:rootEntries.length?rootEntries.map(item=>renderLibraryEntry(item)):<div className="library-empty">No viewable files found.</div>}
        </div>
        <div className="side-section recent-section"><div className="section-label"><span>RECENTLY OPENED</span><BookOpenText size={13}/></div>
          {recent.length?recent.slice(0,5).map(item=><button key={item} className="recent-link" onClick={()=>openFile(item)}><span className="recent-mark"><FileText size={14}/></span><span><b>{item.split('/').pop()}</b><small>{parentOf(item)||'Library'}</small></span></button>):<div className="recent-empty">Files you open will appear here.</div>}
        </div>
        <div className="sidebar-bottom"><div className="storage-card"><div className="storage-icon"><ShieldCheck size={17}/></div><div><b>Your space is private</b><small>Files stay on this server</small></div><span className="storage-status"/></div><div className="sidebar-version">HOME BOT <span>•</span> PERSONAL LIBRARY</div></div>
      </aside>

      <main className={`main-pane ${term?'has-term':''}`}>
        {term?<TerminalPane session={term} data={sessions.find((s)=>s.name===term)||null} refresh={refresh} onGone={()=>{showToast(`Session ${term} ended`);setTerm('');history.replaceState({},'','/')}} toast={showToast}/>:<>
        <div className="page-topline">
          <div className="breadcrumbs">
            <button onClick={()=>loadFolder('')} className={!path&&!file?'crumb-current':''}>Library</button>
            {crumbs.map((crumb,index)=>{const crumbPath=crumbs.slice(0,index+1).join('/');return <span className="crumb-part" key={crumbPath}><ChevronRight size={14}/><button className={!file&&index===crumbs.length-1?'crumb-current':''} onClick={()=>loadFolder(crumbPath)}>{crumb}</button></span>})}
            {file&&<span className="crumb-part"><ChevronRight size={14}/><span className="crumb-file">{file.name}</span></span>}
          </div>
          <button className={`hidden-toggle ${hidden?'hidden-on':''}`} onClick={toggleHidden} title="Toggle hidden files"><span className="toggle-dot"/>Hidden files</button>
        </div>

        {!file?<>
          {!path&&<section className="welcome-hero"><div className="hero-copy"><div className="eyebrow"><Sparkles size={14}/> YOUR IDEAS, IN ONE PLACE</div><h1>Find your next<br/><span>good idea.</span></h1><p>A calmer way to explore the notes, projects, and code you already have.</p><button className="hero-action" onClick={()=>{setSearchOpen(true);searchRef.current?.focus()}}><Search size={16}/> Search files <kbd>/</kbd></button><div className="hero-foot"><span className="hero-avatar">W</span><span>Made for the way <b>you think.</b></span><span className="hero-spark">✦</span></div></div><div className="hero-visual" aria-hidden="true"><div className="visual-glow"/><div className="floating-card card-back"><span className="card-square mint"/><span className="skeleton skeleton-a"/><span className="skeleton skeleton-b"/><span className="skeleton skeleton-c"/></div><div className="floating-card card-front"><div className="mini-window-top"><i/><i/><i/><span>workspace.md</span></div><div className="mini-content"><div className="mini-kicker">A NOTE TO SELF</div><div className="mini-heading">Make room for<br/><em>curiosity.</em></div><div className="mini-rule"/><div className="mini-text">Small ideas have a way<br/>of becoming big things.</div><div className="mini-tags"><span>thoughts</span><span>✦ 03</span></div></div></div><div className="orbit orbit-a"/><div className="orbit orbit-b"/><div className="float-chip chip-top"><span>✦</span> 12 notes today</div><div className="float-chip chip-bottom"><span className="chip-dot"/> all in sync</div></div></section>}
          <section className="files-section">
            <div className="section-heading"><div><div className="section-kicker">{path?'BROWSING FOLDER':'YOUR LIBRARY'}</div><h2>{path?titleCase(path.split('/').at(-1)):'A place for everything'}</h2><p>{path?`${entries.length} readable items in this folder`:'Pick up a project, or wander through what you’ve saved.'}</p></div><div className="section-actions"><label className="file-search"><Search size={15}/><input placeholder="Filter this view…" value={filter} onChange={e=>setFilter(e.target.value)}/><kbd>⌘ F</kbd></label><button className="view-toggle" title="Grid view"><span/><span/><span/><span/></button></div></div>
            {path&&<div className="folder-up-row"><button onClick={()=>loadFolder(parentOf(path))}><ArrowLeft size={15}/> Back to {parentOf(path)||'Library'}</button></div>}
            {error&&<div className="error-banner"><span>!</span>{error}<button onClick={()=>path?loadFolder(path):loadFolder('')}>Try again</button></div>}
            {loading?<div className="file-grid">{Array.from({length:8},(_,i)=><div className="file-skeleton" key={i}><i/><b/><span/></div>)}</div>:filteredEntries.length?<div className="file-grid">{filteredEntries.map(item=>{
              const Icon=item.kind==='folder'?Folder:(FILE_ICON[item.kind]||FileText);const active=file?.path===item.path;
              return <button className={`file-card ${active?'file-card-active':''}`} key={item.path} onClick={()=>item.kind==='folder'?loadFolder(item.path):item.kind==='image'?openFile(item.path):openFile(item.path)}><div className={`file-card-icon ${item.kind}`}><Icon size={20}/></div><div className="file-card-info"><b title={item.name}>{item.name}</b><span>{item.kind==='folder'?'Folder':item.kind==='markdown'?'Markdown':item.kind==='image'?'Image':(ext(item.name).replace('.','').toUpperCase()||'TEXT')} <i>·</i> {item.kind==='folder'?'Open folder':niceBytes(item.size)}</span></div><ChevronRight className="card-arrow" size={16}/></button>
            })}</div>:<div className="empty-state"><div className="empty-icon"><FolderOpen size={25}/></div><h3>{filter?'Nothing matches that filter':'This folder is taking a breath.'}</h3><p>{filter?'Try a shorter name or clear the filter.':'There are no previewable documents or folders here yet.'}</p>{filter&&<button onClick={()=>setFilter('')}>Clear filter</button>}</div>}
            {!path&&foldersWithDocs>0&&<div className="collection-note"><div className="note-icon"><FolderTree size={18}/></div><span><b>{foldersWithDocs} folders, one thoughtful library.</b><small>Hidden and generated folders stay tucked away until you ask for them.</small></span><button onClick={()=>setHidden(!hidden)}>{hidden?'Hide them':'Show hidden'} <ArrowRight size={14}/></button></div>}
          </section>
          <footer className="page-footer"><span>HOME BOT LIBRARY <i>✦</i> MADE FOR YOUR DESK</span><span>READ-ONLY BY DESIGN</span></footer>
        </>:<section className="reader-view">
          <div className="document-toolbar"><div className={`document-kind ${file.kind}`}><span>{file.kind==='markdown'?<FileText size={15}/>:file.kind==='image'?<FileImage size={15}/>:file.kind==='code'?<Code2 size={15}/>:<File size={15}/>}</span>{file.kind==='markdown'?'MARKDOWN FILE':file.kind==='image'?'IMAGE PREVIEW':file.kind==='code'?'SOURCE FILE':'FILE PREVIEW'}<i>·</i>{(langByExt[ext(file.name)]||ext(file.name).replace('.','')||'file').toUpperCase()}</div><div className="document-tools"><span className="file-size">{niceBytes(file.size)}</span>{file.kind==='markdown'&&<div className="segmented-control"><button className={!sourceMode?'selected':''} onClick={()=>setSourceMode(false)}>Read</button><button className={sourceMode?'selected':''} onClick={()=>setSourceMode(true)}>Source</button></div>}{['code','markdown'].includes(file.kind)&&<button className="tool-button" onClick={()=>copy(file.content,'File content copied')} title="Copy file contents"><Copy size={16}/><span>Copy</span></button>}<button className="tool-button" onClick={downloadCurrent} title="Download this file"><ArrowDownToLine size={16}/><span>Save</span></button></div></div>
          <div className={`document-paper ${file.kind==='code'||sourceMode?'paper-code':''}`}>
            <div className="document-title"><div className={`doc-title-icon ${file.kind}`}>{file.kind==='markdown'?<FileText size={20}/>:file.kind==='image'?<FileImage size={20}/>:file.kind==='code'?<Code2 size={20}/>:<File size={20}/>}</div><div><div className="doc-overline">{parentOf(file.path)||'LIBRARY'} <span>↗</span></div><h1>{file.name}</h1></div><button className="icon-button doc-copy" title="Copy file path" onClick={()=>copy(file.path,'Path copied')}><Copy size={16}/></button></div>
            {loading?<div className="doc-loading"><i/><i/><i/><i/><i/></div>:file.kind==='image'?<div className="standalone-image"><img src={`/api/asset?path=${encodeURIComponent(file.path)}`} alt={file.name}/><span>{file.name} <i>·</i> {niceBytes(file.size)}</span></div>:file.kind==='markdown'?(sourceMode?<CodeViewer content={file.content} filename={file.name}/>:<Preview file={file} onOpenFile={openLinked} theme={theme}/>):file.kind==='code'&&!['.html','.htm','.csv','.tsv'].includes(ext(file.name))?<CodeViewer content={file.content} filename={file.name}/>:<UniversalViewer file={file}/>}
            <div className="document-end"><span/><small>END OF FILE</small><span/></div>
          </div>
          <footer className="page-footer"><span>{file.path}</span><span>READ-ONLY BY DESIGN</span></footer>
        </section>}
        </>}
      </main>
    </div>
    {toast&&<div className="toast"><span><Check size={14}/></span>{toast}</div>}
  </div>;
}
