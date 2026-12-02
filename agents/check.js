// What the service accepts from a request.
import fs from 'node:fs';
import path from 'node:path';

export const MODES = ['ask', 'edits', 'read', 'auto'];
export const modeFits = (provider, mode) => MODES.includes(mode) && (mode !== 'auto' || provider === 'claude'); // no bypass mode
export const EFFORT_RE = /^[a-z]{0,10}$/;
export const MODEL_RE = /^[\w.:-]{1,64}$/;
export const fail = (status, message) => Object.assign(new Error(message), { status });
export const isFolder = (p) => typeof p === 'string' && path.isAbsolute(p) && (() => { try { return fs.statSync(p).isDirectory(); } catch { return false; } })();
