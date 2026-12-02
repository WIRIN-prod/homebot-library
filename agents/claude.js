// Claude Code through the Claude Agent SDK, with the host's own sign-in, settings, skills and hooks.

export const clip = (s, n = 4000) => (s.length > n ? `${s.slice(0, n)}\n… (cut)` : s);
const textOf = (content) => (typeof content === 'string' ? content : (content || []).map((c) => c.text || '').join('\n'));
export const summarize = (input = {}) => clip(String(input.command || input.file_path || input.notebook_path || input.path || input.pattern || input.url || input.query || input.description || JSON.stringify(input)), 300);
const PERMISSION = { ask: 'default', edits: 'acceptEdits', read: 'plan' };

// turns SDK messages (live or from history) into chat events
export function claudeReader(emit) {
  const tools = new Map(), streamed = new Map(), blocks = new Map(); // tool id -> item; message id -> text item ids awaiting their final form
  let current = '';
  const item = (it) => emit({ type: 'item', item: it });
  return (m) => {
    if (m.parent_tool_use_id) return; // a subagent's own conversation
    if (m.type === 'stream_event') {
      const e = m.event;
      if (e.type === 'message_start') { current = e.message.id; blocks.clear(); }
      if (e.type === 'content_block_start' && e.content_block.type === 'text') {
        const id = `t:${current}:${e.index}`;
        blocks.set(e.index, id);
        streamed.set(current, [...(streamed.get(current) || []), id]);
        item({ id, kind: 'assistant', text: '' });
      }
      if (e.type === 'content_block_delta' && e.delta.type === 'text_delta' && blocks.has(e.index)) emit({ type: 'delta', id: blocks.get(e.index), text: e.delta.text });
      return;
    }
    const content = m.message?.content;
    if (m.type === 'assistant') {
      (content || []).forEach((c, i) => {
        if (c.type === 'text' && c.text.trim()) item({ id: streamed.get(m.message.id)?.shift() || `t:${m.uuid}:${i}`, kind: 'assistant', text: c.text });
        if (c.type === 'tool_use') {
          const tool = { id: c.id, kind: 'tool', name: c.name, summary: summarize(c.input), files: [c.input?.file_path || c.input?.notebook_path].filter(Boolean), status: 'running', output: '' };
          tools.set(c.id, tool);
          item(tool);
        }
      });
    }
    if (m.type === 'user') {
      const parts = typeof content === 'string' ? [{ type: 'text', text: content }] : content || [];
      parts.forEach((c, i) => {
        if (c.type === 'tool_result' && tools.has(c.tool_use_id)) {
          const tool = { ...tools.get(c.tool_use_id), status: c.is_error ? 'error' : 'ok', output: clip(textOf(c.content)) };
          tools.set(tool.id, tool);
          item(tool);
        }
        if (c.type !== 'text' || m.isMeta || m.isSynthetic || c.text.startsWith('<')) return;
        item(c.text.startsWith('[Request interrupted') ? { id: `u:${m.uuid}:${i}`, kind: 'note', text: 'Stopped' } : { id: `u:${m.uuid}:${i}`, kind: 'user', text: c.text });
      });
    }
  };
}

export function claudeProvider(sdk) {
  const load = async () => sdk || (sdk = await import('@anthropic-ai/claude-agent-sdk'));
  return {
    async list() {
      const { listSessions } = await load();
      return (await listSessions({ limit: 60 })).filter((s) => s.cwd)
        .map((s) => ({ id: s.sessionId, title: s.customTitle || s.summary || s.firstPrompt || 'Conversation', cwd: s.cwd, created: s.createdAt || s.lastModified, updated: s.lastModified }));
    },
    async history(id) {
      const { getSessionMessages } = await load();
      const items = new Map();
      const read = claudeReader((e) => { if (e.type === 'item') items.set(e.item.id, e.item); });
      for (const m of await getSessionMessages(id)) read(m);
      return [...items.values()];
    },
    async open({ id, cwd, mode, model, emit, ask }) {
      const { query } = await load();
      const queue = []; let wake = null, closed = false, sent = 0;
      async function* input() {
        for (;;) {
          while (queue.length) yield queue.shift();
          if (closed) return;
          await new Promise((r) => { wake = r; });
        }
      }
      async function canUseTool(name, args, { suggestions, signal }) {
        if (name === 'AskUserQuestion') {
          const reply = await ask({ kind: 'question', title: 'Claude has a question', questions: args.questions.map((q) => ({ key: q.question, header: q.header, question: q.question, options: q.options || [], multiSelect: !!q.multiSelect })) }, signal);
          if (reply.decision === 'deny') return { behavior: 'deny', message: 'The user did not answer.' };
          return { behavior: 'allow', updatedInput: { ...args, answers: Object.fromEntries(Object.entries(reply.answers || {}).map(([k, v]) => [k, v.join(', ')])) } };
        }
        const plan = name === 'ExitPlanMode';
        const reply = await ask({ kind: 'permission', title: plan ? 'Go ahead with this plan?' : `Allow ${name}?`, detail: plan ? clip(args.plan || '') : summarize(args), canAlways: !!suggestions?.length }, signal);
        if (reply.decision === 'deny') return { behavior: 'deny', message: 'The user said no.' };
        return { behavior: 'allow', updatedInput: args, ...(reply.decision === 'always' && suggestions ? { updatedPermissions: suggestions } : {}) };
      }
      const q = query({ prompt: input(), options: { cwd, ...(id ? { resume: id } : {}), ...(model ? { model } : {}), permissionMode: PERMISSION[mode], includePartialMessages: true, canUseTool,
        settingSources: ['user', 'project', 'local'], systemPrompt: { type: 'preset', preset: 'claude_code' } } });
      const read = claudeReader(emit);
      (async () => {
        try {
          for await (const m of q) {
            if (m.type === 'system' && m.subtype === 'init') emit({ type: 'id', id: m.session_id });
            else if (m.type === 'result') {
              if (m.is_error && m.subtype !== 'error_during_execution') emit({ type: 'item', item: { id: `r:${m.uuid}`, kind: 'note', text: clip(m.result || m.subtype, 500) } });
              emit({ type: 'state', state: 'idle' });
            } else read(m);
          }
          if (!closed) emit({ type: 'closed' });
        } catch (e) { if (!closed) emit({ type: 'closed', error: e.message }); }
      })();
      return {
        send(text) {
          emit({ type: 'item', item: { id: `mine:${Date.now()}:${sent++}`, kind: 'user', text } }); // the SDK does not echo it
          emit({ type: 'state', state: 'working' });
          queue.push({ type: 'user', message: { role: 'user', content: text }, parent_tool_use_id: null, session_id: id || '' });
          wake?.();
        },
        stop: () => q.interrupt().catch(() => {}),
        close() { closed = true; wake?.(); q.close?.(); },
      };
    },
  };
}
