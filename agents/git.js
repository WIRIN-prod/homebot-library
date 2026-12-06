// What git says about a session's folder, and the one thing Homebot changes there: the branch.
import { execFile } from 'node:child_process';
import { fail } from './check.js';

const exec = (command, args, options = {}) => new Promise((resolve, reject) => {
  execFile(command, args, { maxBuffer: 4_000_000, timeout: 15_000, ...options },
    (error, out, err) => (error ? reject(new Error(String(err || error.message).trim())) : resolve(out)));
});
// a repository's own settings must not make reading it (or switching) run a program
const git = (cwd, ...args) => exec('git', ['-C', cwd, '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-c', 'core.quotePath=false', ...args]);
const maybe = (cwd, ...args) => git(cwd, ...args).catch(() => '');
const lines = (text) => text.split('\n').filter(Boolean);

// only a link is made from the remote, so a password written into its address never leaves
export function githubRepo(remote) {
  const m = String(remote).trim().match(/^(?:https:\/\/(?:[^@/]*@)?github\.com\/|ssh:\/\/git@github\.com\/|git@github\.com:)([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/);
  return m ? `https://github.com/${m[1]}/${m[2]}` : '';
}

export async function repo(cwd) {
  let root;
  try { root = (await git(cwd, 'rev-parse', '--show-toplevel')).trim(); } catch { return { repo: false }; }
  const [head, status, branches, log, counts, remote, main] = await Promise.all([
    maybe(cwd, 'symbolic-ref', '--quiet', '--short', 'HEAD'),
    maybe(cwd, 'status', '--porcelain'),
    maybe(cwd, 'for-each-ref', '--format=%(refname:short)', 'refs/heads'),
    maybe(cwd, 'log', '-n', '20', '--format=%h%x1f%s%x1f%an%x1f%ct'),
    maybe(cwd, 'rev-list', '--left-right', '--count', '@{upstream}...HEAD'),
    maybe(cwd, 'remote', 'get-url', 'origin'),
    maybe(cwd, 'symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD'),
  ]);
  const [behind, ahead] = counts.trim().split(/\s+/).map(Number);
  return {
    repo: true, root,
    branch: head.trim() || (await maybe(cwd, 'rev-parse', '--short', 'HEAD')).trim(), detached: !head.trim(),
    upstream: !!counts, ahead: ahead || 0, behind: behind || 0,
    dirty: lines(status).length,
    branches: lines(branches).slice(0, 200),
    main: main.trim().replace(/^origin\//, '') || 'main',
    commits: lines(log).map((l) => { const [hash, subject, author, at] = l.split('\x1f'); return { hash, subject, author, at: Number(at) * 1000 }; }),
    web: githubRepo(remote),
  };
}

// only a branch that is already there; git itself refuses when switching would overwrite uncommitted work
export async function switchBranch(cwd, branch) {
  const found = await repo(cwd);
  if (!found.repo || !found.branches.includes(branch)) throw fail(400, 'No such branch.');
  try { await git(cwd, 'switch', '--no-guess', branch); }
  catch (e) { throw fail(409, e.message.slice(0, 600)); }
}

const gh = (cwd) => exec('gh', ['pr', 'view', '--json', 'number,title,state,url'], { cwd, env: { ...process.env, GH_PROMPT_DISABLED: '1' } });
export async function pullRequest(cwd, view = gh) {
  try { return JSON.parse(await view(cwd)); } catch { return null; } // none, no GitHub, or gh not signed in
}
