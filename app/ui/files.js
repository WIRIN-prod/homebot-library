'use client';

// Browsing and reading the library (moved from reader.js; the look is unchanged).
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import hljs from 'highlight.js';
import {
  ArrowDownToLine, ArrowLeft, ArrowRight, BookOpenText, ChevronRight, Code2, Copy, FileCode2, FileImage,
  File, FileText, Folder, FolderOpen, FolderTree, Search, Sparkles,
} from 'lucide-react';

export const FILE_ICON = { markdown: FileText, code: FileCode2, image: FileImage, file: File };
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
export function parentOf(value) { const i=value.lastIndexOf('/'); return i<0?'':value.slice(0,i); }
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

const BROWSER_VIEWED = ['.pdf','.mp4','.m4v','.webm','.mov','.ogv','.mp3','.m4a','.wav','.ogg','.oga','.flac','.aac','.opus','.html','.htm','.docx','.xlsx','.pptx'];

async function list(path, hidden) {
  const response = await fetch(`/api/files?path=${encodeURIComponent(path)}&hidden=${hidden}`, { cache: 'no-store' });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || 'Could not open this folder.');
  return body.entries || [];
}

// path = the folder to browse; filePath = the file to read, if any
export default function Files({ path: folderPath, filePath, hidden, theme, onNavigate, onToggleHidden, onSearch, onOpened, toast, actions }) {
  const [view, setView] = useState({ loading: true, entries: [], file: null, error: '' });
  const [sourceMode, setSourceMode] = useState(false);
  const [filter, setFilter] = useState('');
  const [attempt, setAttempt] = useState(0);
  const path = filePath ? parentOf(filePath) : folderPath;

  useEffect(() => {
    let stale = false;
    setView((old) => ({ ...old, loading: true, error: '', file: null })); setSourceMode(false); setFilter('');
    (async () => {
      const entries = await list(path, hidden);
      if (!filePath) return { entries, file: null };
      const meta = entries.find((entry) => entry.path === filePath);
      if (!meta || meta.kind === 'folder') throw new Error('Could not find this file.');
      let file = { ...meta, content: '' };
      if (meta.kind !== 'image' && !BROWSER_VIEWED.includes(ext(filePath)) && ['markdown','code'].includes(meta.kind)) {
        const response = await fetch(fileUrl(filePath), { cache: 'no-store' });
        file = await response.json();
        if (!response.ok) throw new Error(file.error || 'Could not open this file.');
      }
      return { entries, file };
    })().then(({ entries, file }) => { if (stale) return; setView({ loading: false, entries, file, error: '' }); if (file) onOpened(filePath); },
      (e) => { if (!stale) setView({ loading: false, entries: [], file: null, error: e.message }); });
    return () => { stale = true; };
  }, [path, filePath, hidden, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const { loading, entries, file, error } = view;
  const filteredEntries = useMemo(() => entries.filter((item) => item.name.toLocaleLowerCase().includes(filter.toLocaleLowerCase())), [entries, filter]);
  const crumbs = path ? path.split('/').filter(Boolean) : [];
  const foldersWithDocs = entries.filter((item) => item.kind === 'folder').length;
  const copy = async (value, message = 'Copied to clipboard') => { try { await navigator.clipboard.writeText(value); toast(message); } catch { toast('Clipboard unavailable'); } };
  const openLinked = (target, folder = false) => onNavigate(folder ? { path: target } : { file: target });
  function downloadCurrent() { if(!file)return;const a=document.createElement('a');if(file.kind==='markdown'||file.kind==='code'){a.href=URL.createObjectURL(new Blob([file.content],{type:'text/plain;charset=utf-8'}));setTimeout(()=>URL.revokeObjectURL(a.href),1000)}else a.href=`/api/raw?path=${encodeURIComponent(file.path)}`;a.download=file.name;a.click(); }

  return <>
        <div className="page-topline">
          <div className="breadcrumbs">
            <button onClick={()=>onNavigate({path:''})} className={!path&&!file?'crumb-current':''}>Library</button>
            {crumbs.map((crumb,index)=>{const crumbPath=crumbs.slice(0,index+1).join('/');return <span className="crumb-part" key={crumbPath}><ChevronRight size={14}/><button className={!file&&index===crumbs.length-1?'crumb-current':''} onClick={()=>onNavigate({path:crumbPath})}>{crumb}</button></span>})}
            {file&&<span className="crumb-part"><ChevronRight size={14}/><span className="crumb-file">{file.name}</span></span>}
          </div>
          <div className="topline-actions">{actions?.(path)}<button className={`hidden-toggle ${hidden?'hidden-on':''}`} onClick={onToggleHidden} title="Toggle hidden files"><span className="toggle-dot"/>Hidden files</button></div>
        </div>

        {!file?<>
          {!path&&<section className="welcome-hero"><div className="hero-copy"><div className="eyebrow"><Sparkles size={14}/> YOUR IDEAS, IN ONE PLACE</div><h1>Find your next<br/><span>good idea.</span></h1><p>A calmer way to explore the notes, projects, and code you already have.</p><button className="hero-action" onClick={onSearch}><Search size={16}/> Search files <kbd>/</kbd></button><div className="hero-foot"><span className="hero-avatar">W</span><span>Made for the way <b>you think.</b></span><span className="hero-spark">✦</span></div></div><div className="hero-visual" aria-hidden="true"><div className="visual-glow"/><div className="floating-card card-back"><span className="card-square mint"/><span className="skeleton skeleton-a"/><span className="skeleton skeleton-b"/><span className="skeleton skeleton-c"/></div><div className="floating-card card-front"><div className="mini-window-top"><i/><i/><i/><span>workspace.md</span></div><div className="mini-content"><div className="mini-kicker">A NOTE TO SELF</div><div className="mini-heading">Make room for<br/><em>curiosity.</em></div><div className="mini-rule"/><div className="mini-text">Small ideas have a way<br/>of becoming big things.</div><div className="mini-tags"><span>thoughts</span><span>✦ 03</span></div></div></div><div className="orbit orbit-a"/><div className="orbit orbit-b"/><div className="float-chip chip-top"><span>✦</span> 12 notes today</div><div className="float-chip chip-bottom"><span className="chip-dot"/> all in sync</div></div></section>}
          <section className="files-section">
            <div className="section-heading"><div><div className="section-kicker">{path?'BROWSING FOLDER':'YOUR LIBRARY'}</div><h2>{path?titleCase(path.split('/').at(-1)):'A place for everything'}</h2><p>{path?`${entries.length} readable items in this folder`:'Pick up a project, or wander through what you’ve saved.'}</p></div><div className="section-actions"><label className="file-search"><Search size={15}/><input placeholder="Filter this view…" value={filter} onChange={e=>setFilter(e.target.value)}/><kbd>⌘ F</kbd></label><button className="view-toggle" title="Grid view"><span/><span/><span/><span/></button></div></div>
            {path&&<div className="folder-up-row"><button onClick={()=>onNavigate({path:parentOf(path)})}><ArrowLeft size={15}/> Back to {parentOf(path)||'Library'}</button></div>}
            {error&&<div className="error-banner"><span>!</span>{error}<button onClick={()=>setAttempt((n)=>n+1)}>Try again</button></div>}
            {loading?<div className="file-grid">{Array.from({length:8},(_,i)=><div className="file-skeleton" key={i}><i/><b/><span/></div>)}</div>:filteredEntries.length?<div className="file-grid">{filteredEntries.map(item=>{
              const Icon=item.kind==='folder'?Folder:(FILE_ICON[item.kind]||FileText);const active=file?.path===item.path;
              return <button className={`file-card ${active?'file-card-active':''}`} key={item.path} onClick={()=>onNavigate(item.kind==='folder'?{path:item.path}:{file:item.path})}><div className={`file-card-icon ${item.kind}`}><Icon size={20}/></div><div className="file-card-info"><b title={item.name}>{item.name}</b><span>{item.kind==='folder'?'Folder':item.kind==='markdown'?'Markdown':item.kind==='image'?'Image':(ext(item.name).replace('.','').toUpperCase()||'TEXT')} <i>·</i> {item.kind==='folder'?'Open folder':niceBytes(item.size)}</span></div><ChevronRight className="card-arrow" size={16}/></button>
            })}</div>:<div className="empty-state"><div className="empty-icon"><FolderOpen size={25}/></div><h3>{filter?'Nothing matches that filter':'This folder is taking a breath.'}</h3><p>{filter?'Try a shorter name or clear the filter.':'There are no previewable documents or folders here yet.'}</p>{filter&&<button onClick={()=>setFilter('')}>Clear filter</button>}</div>}
            {!path&&foldersWithDocs>0&&<div className="collection-note"><div className="note-icon"><FolderTree size={18}/></div><span><b>{foldersWithDocs} folders, one thoughtful library.</b><small>Hidden and generated folders stay tucked away until you ask for them.</small></span><button onClick={onToggleHidden}>{hidden?'Hide them':'Show hidden'} <ArrowRight size={14}/></button></div>}
          </section>
          <footer className="page-footer"><span>HOME BOT LIBRARY <i>✦</i> MADE FOR YOUR DESK</span><span>FILES ARE READ-ONLY</span></footer>
        </>:<section className="reader-view">
          <div className="document-toolbar"><div className={`document-kind ${file.kind}`}><span>{file.kind==='markdown'?<FileText size={15}/>:file.kind==='image'?<FileImage size={15}/>:file.kind==='code'?<Code2 size={15}/>:<File size={15}/>}</span>{file.kind==='markdown'?'MARKDOWN FILE':file.kind==='image'?'IMAGE PREVIEW':file.kind==='code'?'SOURCE FILE':'FILE PREVIEW'}<i>·</i>{(langByExt[ext(file.name)]||ext(file.name).replace('.','')||'file').toUpperCase()}</div><div className="document-tools"><span className="file-size">{niceBytes(file.size)}</span>{file.kind==='markdown'&&<div className="segmented-control"><button className={!sourceMode?'selected':''} onClick={()=>setSourceMode(false)}>Read</button><button className={sourceMode?'selected':''} onClick={()=>setSourceMode(true)}>Source</button></div>}{['code','markdown'].includes(file.kind)&&<button className="tool-button" onClick={()=>copy(file.content,'File content copied')} title="Copy file contents"><Copy size={16}/><span>Copy</span></button>}<button className="tool-button" onClick={downloadCurrent} title="Download this file"><ArrowDownToLine size={16}/><span>Save</span></button></div></div>
          <div className={`document-paper ${file.kind==='code'||sourceMode?'paper-code':''}`}>
            <div className="document-title"><div className={`doc-title-icon ${file.kind}`}>{file.kind==='markdown'?<FileText size={20}/>:file.kind==='image'?<FileImage size={20}/>:file.kind==='code'?<Code2 size={20}/>:<File size={20}/>}</div><div><div className="doc-overline">{parentOf(file.path)||'LIBRARY'} <span>↗</span></div><h1>{file.name}</h1></div><button className="icon-button doc-copy" title="Copy file path" onClick={()=>copy(file.path,'Path copied')}><Copy size={16}/></button></div>
            {loading?<div className="doc-loading"><i/><i/><i/><i/><i/></div>:file.kind==='image'?<div className="standalone-image"><img src={`/api/asset?path=${encodeURIComponent(file.path)}`} alt={file.name}/><span>{file.name} <i>·</i> {niceBytes(file.size)}</span></div>:file.kind==='markdown'?(sourceMode?<CodeViewer content={file.content} filename={file.name}/>:<Preview file={file} onOpenFile={openLinked} theme={theme}/>):file.kind==='code'&&!['.html','.htm','.csv','.tsv'].includes(ext(file.name))?<CodeViewer content={file.content} filename={file.name}/>:<UniversalViewer file={file}/>}
            <div className="document-end"><span/><small>END OF FILE</small><span/></div>
          </div>
          <footer className="page-footer"><span>{file.path}</span><span>FILES ARE READ-ONLY</span></footer>
        </section>}
  </>;
}
