// Codex through `codex app-server` (JSON-RPC over stdio), with the host's own `codex login`.
import { spawn } from 'node:child_process';
import readline from 'node:readline';
import { clip } from './claude.js';

const POLICY = { ask: { approvalPolicy: 'untrusted', sandbox: 'workspace-write' }, edits: { approvalPolicy: 'on-request', sandbox: 'workspace-write' }, read: { approvalPolicy: 'on-request', sandbox: 'read-only' } };
const STATUS = { inProgress: 'running', completed: 'ok', failed: 'error', declined: 'error' };

export function codexItem(i) {
  if (i.type === 'userMessage') return { id: i.id, kind: 'user', text: i.content.map((c) => c.text || '').join('\n') };
  if (i.type === 'agentMessage' || i.type === 'plan') return { id: i.id, kind: 'assistant', text: i.text };
  const tool = (name, summary, files = [], output = '', failed = false) => ({ id: i.id, kind: 'tool', name, summary: clip(summary, 300), files, status: failed ? 'error' : STATUS[i.status] || 'ok', output: clip(output) });
  if (i.type === 'commandExecution') return tool('Run', i.command, [], i.aggregatedOutput || '', !!i.exitCode);
  if (i.type === 'fileChange') return tool('Edit files', i.changes.map((c) => c.path).join(', '), i.changes.map((c) => c.path), i.changes.map((c) => c.diff).join('\n'));
  if (i.type === 'mcpToolCall') return tool(`${i.server}: ${i.tool}`, JSON.stringify(i.arguments ?? {}), [], i.error?.message || '', !!i.error);
  if (i.type === 'webSearch') return tool('Web search', i.query || '');
  return null;
}

// one app-server process serves every Codex chat; it is started on first use and again if it dies
function rpc() {
  let child = null, ready = null, id = 0;
  const waiting = new Map(), threads = new Map(); // threadId -> { event, request }
  const write = (o) => child?.stdin.write(`${JSON.stringify(o)}\n`);
  const raw = (method, params) => new Promise((ok, no) => { waiting.set(++id, { ok, no }); write({ id, method, params }); });
  function start() {
    child = spawn('codex', ['app-server'], { stdio: ['pipe', 'pipe', 'inherit'] });
    const gone = (why) => {
      ready = null; child = null;
      for (const w of waiting.values()) w.no(new Error(why));
      waiting.clear();
      for (const t of threads.values()) t.closed(why);
      threads.clear();
    };
    child.on('error', (e) => gone(e.message));
    child.on('exit', () => gone('Codex stopped.'));
    readline.createInterface({ input: child.stdout }).on('line', async (line) => {
      let m; try { m = JSON.parse(line); } catch { return; }
      if (m.method && m.id !== undefined) {
        const handler = threads.get(m.params?.threadId);
        try {
          const result = await handler?.request(m.method, m.params);
          write(result ? { id: m.id, result } : { id: m.id, error: { code: -32601, message: 'Not supported by Homebot.' } });
        } catch (e) { write({ id: m.id, error: { code: -32000, message: e.message } }); }
      } else if (m.method) threads.get(m.params?.threadId)?.event(m.method, m.params);
      else {
        const w = waiting.get(m.id); waiting.delete(m.id);
        if (m.error) w?.no(new Error(m.error.message)); else w?.ok(m.result);
      }
    });
    return raw('initialize', { clientInfo: { name: 'homebot', title: 'Homebot', version: '1' }, capabilities: null }).then(() => write({ method: 'initialized' }));
  }
  return {
    async call(method, params) { await (ready ||= start()); return raw(method, params); },
    threads,
    close() { child?.kill(); },
  };
}

export function codexProvider(server = rpc()) {
  return {
    async list() {
      const { data } = await server.call('thread/list', { limit: 60 });
      return data.map((t) => ({ id: t.id, title: t.name || t.preview || 'Conversation', cwd: t.cwd, created: t.createdAt * 1000, updated: t.updatedAt * 1000 }));
    },
    async history(id) {
      const { thread } = await server.call('thread/read', { threadId: id, includeTurns: true });
      return thread.turns.flatMap((t) => t.items.map(codexItem)).filter(Boolean);
    },
    async open({ id, cwd, mode, model, emit, ask }) {
      const params = { ...POLICY[mode], ...(model ? { model } : {}) };
      const opened = await (id ? server.call('thread/resume', { threadId: id, ...params, excludeTurns: true }) : server.call('thread/start', { cwd, ...params }))
        .catch((e) => { throw /active writer/.test(e.message) ? new Error('This conversation is open somewhere else, such as a terminal. Close it there first.') : e; });
      const threadId = opened.thread.id;
      const seen = new Map(), asking = new AbortController();
      let turnId = '', trouble = '';
      const item = (raw) => { const it = codexItem(raw); if (it) { seen.set(it.id, it); emit({ type: 'item', item: it }); } };
      server.threads.set(threadId, {
        closed: (why) => emit({ type: 'closed', error: why }),
        event(method, p) {
          if (method === 'turn/started') { turnId = p.turn.id; trouble = ''; }
          if (method === 'error' && !p.willRetry) trouble = p.error?.message || '';
          if (method === 'item/started' || method === 'item/completed') item(p.item);
          if (method === 'item/agentMessage/delta') emit({ type: 'delta', id: p.itemId, text: p.delta });
          if (method === 'turn/completed') {
            if (p.turn.status === 'interrupted') emit({ type: 'item', item: { id: `n:${p.turn.id}`, kind: 'note', text: 'Stopped' } });
            if (p.turn.status === 'failed') emit({ type: 'item', item: { id: `n:${p.turn.id}`, kind: 'note', text: p.turn.error?.message || trouble || 'Codex could not finish.' } });
            emit({ type: 'state', state: 'idle' });
          }
        },
        async request(method, p) {
          const approve = async (title, detail) => {
            const { decision } = await ask({ kind: 'permission', title, detail, canAlways: true }, asking.signal);
            return { decision: { allow: 'accept', always: 'acceptForSession', deny: 'decline' }[decision] };
          };
          if (method === 'item/commandExecution/requestApproval') return approve('Run this command?', clip(`${p.command || p.reason || ''}`, 1000));
          if (method === 'item/fileChange/requestApproval') return approve('Change these files?', seen.get(p.itemId)?.summary || p.reason || '');
          if (method === 'item/tool/requestUserInput') {
            const reply = await ask({ kind: 'question', title: 'Codex has a question', questions: p.questions.map((q) => ({ key: q.id, header: q.header, question: q.question, options: q.options || [], multiSelect: false })) }, asking.signal);
            return { answers: Object.fromEntries(Object.entries(reply.answers || {}).map(([k, v]) => [k, { answers: v }])) };
          }
          if (method === 'mcpServer/elicitation/request') return { action: 'decline', content: null, _meta: null };
          return null;
        },
      });
      emit({ type: 'id', id: threadId });
      return {
        send(text) {
          emit({ type: 'state', state: 'working' });
          server.call('turn/start', { threadId, input: [{ type: 'text', text, text_elements: [] }] })
            .catch((e) => { emit({ type: 'item', item: { id: `n:${Date.now()}`, kind: 'note', text: e.message } }); emit({ type: 'state', state: 'idle' }); });
        },
        stop: () => server.call('turn/interrupt', { threadId, turnId }).catch(() => {}),
        close() { asking.abort(); server.threads.delete(threadId); server.call('thread/unsubscribe', { threadId }).catch(() => {}); },
      };
    },
    close: () => server.close?.(),
  };
}
