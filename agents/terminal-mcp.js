// The two terminal tools, as a stdio MCP server both Claude and Codex can start. It only forwards to the agent service.
import readline from 'node:readline';

const { HOMEBOT_AGENTS: url, HOMEBOT_KEY: key, HOMEBOT_TERM: term } = process.env;
const TOOLS = [
  { name: 'terminal_run', description: 'Type a command into the shared terminal and wait for it to finish. The user can see and use this terminal. If the result says it is waiting for the user (a password prompt), tell them and call terminal_read later; never ask them to paste a password into the chat. Set ask to true to have the user approve the command first, for example after a failure that needs their go-ahead.',
    inputSchema: { type: 'object', properties: { command: { type: 'string' }, ask: { type: 'boolean' } }, required: ['command'] } },
  { name: 'terminal_read', description: 'Read the current screen of the shared terminal.', inputSchema: { type: 'object', properties: {} } },
];

async function call(name, args) {
  const response = await fetch(`${url}/api/terminal/${name === 'terminal_run' ? 'run' : 'read'}`, {
    method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ term, ...args }) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
  return data.text;
}

const reply = (id, result, error) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, ...(error ? { error } : { result }) })}\n`);
readline.createInterface({ input: process.stdin }).on('line', async (line) => {
  let m; try { m = JSON.parse(line); } catch { return; }
  if (m.id === undefined) return; // notifications need no answer
  if (m.method === 'initialize') return reply(m.id, { protocolVersion: m.params?.protocolVersion || '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'homebot', version: '1' } });
  if (m.method === 'tools/list') return reply(m.id, { tools: TOOLS });
  if (m.method === 'tools/call') {
    try { return reply(m.id, { content: [{ type: 'text', text: await call(m.params.name, m.params.arguments || {}) }] }); }
    catch (e) { return reply(m.id, { content: [{ type: 'text', text: e.message }], isError: true }); }
  }
  reply(m.id, null, { code: -32601, message: 'Unknown method' });
});
