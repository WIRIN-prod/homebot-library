// Extra care when the library is the whole server (DOCS_DIR=/).
const NEVER = new Set(['proc', 'sys', 'dev']); // live kernel and process data, not files
const NOISE = new Set([...NEVER, 'run', 'usr', 'var', 'snap', 'boot', 'lib', 'lib32', 'lib64', 'lost+found']);

export const blockedPath = (hostRoot, relative) => hostRoot === '/' && NEVER.has(relative.split('/')[0]);
export const skipInSearch = (hostRoot, parent, name) => hostRoot === '/' && !parent && NOISE.has(name);
