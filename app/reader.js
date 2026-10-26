'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import hljs from 'highlight.js';
import {
  ArrowDownToLine, ArrowLeft, ArrowRight, BookOpenText, Check, ChevronDown,
  ChevronRight, ChevronsUpDown, Code2, Command, Copy, FileCode2, FileImage,
  FileText, Folder, FolderOpen, FolderTree, GalleryVerticalEnd, Home,
  LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Search, ShieldCheck,
  Sparkles, Sun, X,
} from 'lucide-react';

const FILE_ICON = { markdown: FileText, code: FileCode2, image: FileImage };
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

function Preview({ file, onOpenFile }) {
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
    pre({children,...props}){return <pre {...props}>{children}</pre>},
  }}>{file.content}</ReactMarkdown></div>;
}

function LoginStatus() { return <span className="safe-status"><span className="status-pip"/> PRIVATE SESSION</span>; }

export default function Reader() {
  const router = useRouter();
  const searchRef = useRef(null);
  const [path, setPath] = useState('');
  const [entries, setEntries] = useState([]);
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

  const loadFolder = useCallback(async (nextPath = '', push = true, nextHidden = hidden) => {
    setLoading(true); setError(''); setFile(null); setPath(nextPath); setFilter(''); setMobileNav(false);
    try {
      const response = await fetch(`/api/files?path=${encodeURIComponent(nextPath)}&hidden=${nextHidden}`, { cache: 'no-store' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Could not open this folder.');
      setEntries(body.entries || []);
      if (push) history.pushState({ path: nextPath }, '', nextPath ? `/?path=${encodeURIComponent(nextPath)}` : '/');
    } catch (e) { setError(e.message); setEntries([]); }
    finally { setLoading(false); }
  }, [hidden]);

  const openFile = useCallback(async (nextPath, push = true) => {
    if (!nextPath) return;
    setLoading(true); setError(''); setSourceMode(false);
    try {
      const imageFile = /\.(png|jpe?g|gif|webp|svg|avif|ico|bmp)$/i.test(nextPath);
      const [response, listing] = await Promise.all([
        imageFile ? Promise.resolve(null) : fetch(fileUrl(nextPath), { cache: 'no-store' }),
        fetch(`/api/files?path=${encodeURIComponent(parentOf(nextPath))}&hidden=${hidden}`, { cache: 'no-store' }),
      ]);
      const body = imageFile ? null : await response.json();
      const dir = await listing.json();
      if (!imageFile && !response.ok) throw new Error(body.error || 'Could not open this file.');
      const imageMeta = imageFile ? (dir.entries||[]).find((entry)=>entry.path===nextPath) : null;
      if (imageFile && !imageMeta) throw new Error('Could not find this image.');
      setFile(imageFile ? {...imageMeta,content:''} : body); setPath(parentOf(nextPath)); setEntries(dir.entries || []);
      if (push) history.pushState({ file: nextPath }, '', `/?file=${encodeURIComponent(nextPath)}`);
      setRecent((old) => [nextPath, ...old.filter((item)=>item!==nextPath)].slice(0,5));
      try { localStorage.setItem('homebot-recent', JSON.stringify([nextPath, ...JSON.parse(localStorage.getItem('homebot-recent')||'[]').filter((item)=>item!==nextPath)].slice(0,5))); } catch {}
    } catch (e) { setError(e.message); setFile(null); }
    finally { setLoading(false); }
  }, [hidden]);

  useEffect(() => {
    try { setTheme(localStorage.getItem('homebot-theme') || 'light'); setRecent(JSON.parse(localStorage.getItem('homebot-recent')||'[]')); } catch {}
    const params = new URLSearchParams(location.search);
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

  const folders = useMemo(()=>entries.filter(item=>item.kind==='folder'),[entries]);
  const files = useMemo(()=>entries.filter(item=>item.kind!=='folder'),[entries]);
  const filteredEntries = useMemo(()=>entries.filter(item=>item.name.toLocaleLowerCase().includes(filter.toLocaleLowerCase())),[entries,filter]);
  const crumbs = path ? path.split('/').filter(Boolean) : [];
  const foldersWithDocs = folders.length;

  function showToast(message) { setToast(message); setTimeout(()=>setToast(''),1800); }
  async function copy(value, message='Copied to clipboard') { try { await navigator.clipboard.writeText(value); showToast(message); } catch { showToast('Clipboard unavailable'); } }
  async function logout() { await fetch('/api/auth/logout',{method:'POST'}); router.refresh(); }
  function choose(result) { setSearchOpen(false);setSearch('');setResults([]);setMobileNav(false);result.kind==='folder'?loadFolder(result.path):openFile(result.path); }
  function openLinked(target, folder=false) { folder?loadFolder(target):openFile(target); }
  function toggleHidden() { const next=!hidden;setHidden(next);loadFolder(path,true,next); }
  function downloadCurrent() { if(!file)return;const a=document.createElement('a');if(file.kind==='image'){a.href=`/api/asset?path=${encodeURIComponent(file.path)}`}else{a.href=URL.createObjectURL(new Blob([file.content],{type:'text/plain;charset=utf-8'}))}a.download=file.name;a.click();if(file.kind!=='image')setTimeout(()=>URL.revokeObjectURL(a.href),1000); }

  return <div className="reader-shell" data-theme={theme}>
    <header className="topbar">
      <button className="mobile-menu icon-button" aria-label="Toggle navigation" onClick={()=>setMobileNav(!mobileNav)}><Menu size={19}/></button>
      <button className="brand-lockup" onClick={()=>loadFolder('')}><span className="brand-mark"><GalleryVerticalEnd size={18}/></span><span className="brand-title">homebot<span>library</span></span></button>
      <div className="topbar-divider"/>
      <div className="global-search-wrap">
        <Search size={17}/><input ref={searchRef} value={search} onFocus={()=>setSearchOpen(true)} onChange={e=>{setSearch(e.target.value);setSearchOpen(true)}} placeholder="Search your library…" aria-label="Search your files"/>
        {search?<button className="search-clear" onClick={()=>{setSearch('');setResults([]);searchRef.current?.focus()}} aria-label="Clear search"><X size={15}/></button>:<kbd><Command size={11}/> K</kbd>}
        {searchOpen&&search.trim().length>1&&<div className="search-popover"><div className="popover-head"><span>{searching?'SEARCHING…':`${results.length}${results.length===120?'+':''} MATCHES`}</span><button onClick={()=>setSearchOpen(false)}><X size={14}/></button></div>{results.length?results.slice(0,12).map(item=><button className="search-result" key={item.path} onClick={()=>choose(item)}><span className={`file-icon ${item.kind}`}>{item.kind==='folder'?<Folder size={16}/>:item.kind==='markdown'?<FileText size={16}/>:<Code2 size={16}/>}</span><span className="result-copy"><b>{item.name}</b><small>{item.path}</small></span><ArrowRight size={14}/></button>):<div className="search-empty">{searching?'Finding matching files…':'No matching files found.'}</div>}<div className="popover-foot">Searches names across your library <span>ESC to close</span></div></div>}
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
        <div className="side-section"><div className="section-label"><span>LIBRARY</span><span className="count-pill">{folders.length}</span></div>
          {loading&&path===''?<div className="skeleton-nav"><i/><i/><i/></div>:folders.slice(0,18).map(folder=><button key={folder.path} className={`nav-link folder-nav ${path===folder.path||path.startsWith(folder.path+'/')?'nav-current':''}`} onClick={()=>loadFolder(folder.path)}><Folder size={16}/><span>{folder.name}</span><ChevronRight className="nav-arrow" size={14}/></button>)}
          {folders.length>18&&<button className="nav-link muted-link" onClick={()=>loadFolder('')}><ChevronsUpDown size={15}/><span>View all folders</span></button>}
        </div>
        <div className="side-section recent-section"><div className="section-label"><span>RECENTLY OPENED</span><BookOpenText size={13}/></div>
          {recent.length?recent.slice(0,5).map(item=><button key={item} className="recent-link" onClick={()=>openFile(item)}><span className="recent-mark"><FileText size={14}/></span><span><b>{item.split('/').pop()}</b><small>{parentOf(item)||'Library'}</small></span></button>):<div className="recent-empty">Files you open will appear here.</div>}
        </div>
        <div className="sidebar-bottom"><div className="storage-card"><div className="storage-icon"><ShieldCheck size={17}/></div><div><b>Your space is private</b><small>Files stay on this server</small></div><span className="storage-status"/></div><div className="sidebar-version">HOME BOT <span>•</span> PERSONAL LIBRARY</div></div>
      </aside>

      <main className="main-pane">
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
          <div className="document-toolbar"><div className={`document-kind ${file.kind}`}><span>{file.kind==='markdown'?<FileText size={15}/>:file.kind==='image'?<FileImage size={15}/>:<Code2 size={15}/>}</span>{file.kind==='markdown'?'MARKDOWN FILE':file.kind==='image'?'IMAGE PREVIEW':'SOURCE FILE'}<i>·</i>{(langByExt[ext(file.name)]||ext(file.name).replace('.','')||'text').toUpperCase()}</div><div className="document-tools"><span className="file-size">{niceBytes(file.size)}</span>{file.kind==='markdown'&&<div className="segmented-control"><button className={!sourceMode?'selected':''} onClick={()=>setSourceMode(false)}>Read</button><button className={sourceMode?'selected':''} onClick={()=>setSourceMode(true)}>Source</button></div>}{file.kind!=='image'&&<button className="tool-button" onClick={()=>copy(file.content,'File content copied')} title="Copy file contents"><Copy size={16}/><span>Copy</span></button>}<button className="tool-button" onClick={downloadCurrent} title="Download this file"><ArrowDownToLine size={16}/><span>Save</span></button></div></div>
          <div className={`document-paper ${file.kind==='code'||sourceMode?'paper-code':''}`}>
            <div className="document-title"><div className="doc-title-icon">{file.kind==='markdown'?<FileText size={20}/>:<Code2 size={20}/>}</div><div><div className="doc-overline">{parentOf(file.path)||'LIBRARY'} <span>↗</span></div><h1>{file.name}</h1></div><button className="icon-button doc-copy" title="Copy file path" onClick={()=>copy(file.path,'Path copied')}><Copy size={16}/></button></div>
            {loading?<div className="doc-loading"><i/><i/><i/><i/><i/></div>:file.kind==='image'?<div className="standalone-image"><img src={`/api/asset?path=${encodeURIComponent(file.path)}`} alt={file.name}/><span>{file.name} <i>·</i> {niceBytes(file.size)}</span></div>:file.kind==='markdown'&&!sourceMode?<Preview file={file} onOpenFile={openLinked}/>:<CodeViewer content={file.content} filename={file.name}/>}
            <div className="document-end"><span/><small>END OF FILE</small><span/></div>
          </div>
          <footer className="page-footer"><span>{file.path}</span><span>READ-ONLY BY DESIGN</span></footer>
        </section>}
      </main>
    </div>
    {toast&&<div className="toast"><span><Check size={14}/></span>{toast}</div>}
  </div>;
}
