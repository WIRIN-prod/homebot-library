import fs from 'node:fs/promises';
import path from 'node:path';
import { blockedPath } from './whole-disk.js';

export const ROOT = process.env.DOCS_ROOT || '/docs';
export const EXTENSIONS = new Set([
  '.md', '.mdx', '.mdoc', '.txt', '.rst', '.adoc', '.markdown',
  '.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts',
  '.py', '.go', '.rs', '.java', '.kt', '.kts', '.c', '.h', '.cc', '.cpp', '.hpp',
  '.cs', '.php', '.rb', '.swift', '.sh', '.bash', '.zsh', '.fish', '.ps1',
  '.html', '.htm', '.css', '.scss', '.sass', '.less', '.json', '.jsonc', '.json5',
  '.yaml', '.yml', '.toml', '.xml', '.sql', '.graphql', '.gql', '.proto',
  '.dockerfile', '.makefile', '.ini', '.conf', '.properties', '.env.example', '.csv', '.tsv',
  '.vue', '.svelte', '.astro', '.ipynb', '.diff', '.patch', '.log',
]);
export const PLAIN_NAMES = new Set([
  'README', 'LICENSE', 'NOTICE', 'Dockerfile', 'Makefile', 'Containerfile',
  'Procfile', 'Justfile', 'Gemfile', 'Rakefile', 'Brewfile', 'Taskfile',
  '.gitignore', '.dockerignore', '.editorconfig', '.npmrc', '.nvmrc', '.env', '.env.local', '.env.development', '.env.production', '.env.example',
]);
export const IMAGE_TYPES = new Map([
  ['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'],
  ['.gif', 'image/gif'], ['.webp', 'image/webp'], ['.svg', 'image/svg+xml'],
  ['.avif', 'image/avif'], ['.ico', 'image/x-icon'], ['.bmp', 'image/bmp'],
]);
export const OMIT_DIRS = new Set(['.git', 'node_modules', '.next', 'dist', 'build', 'coverage', '.cache', '.turbo']);

// HTML and SVG can run script when opened directly, which would then act as the signed-in user
export function sandboxHeaders(extension) {
  return ['.html', '.htm', '.svg'].includes(extension)
    ? { 'content-security-policy': "sandbox; default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'" } : {};
}

export function isReadableText(name) {
  return EXTENSIONS.has(path.extname(name).toLowerCase()) || PLAIN_NAMES.has(path.basename(name));
}

export function cleanRelative(input = '') {
  const value = input.replaceAll('\\', '/').replace(/^\/+/, '');
  const normalized = path.posix.normalize(value || '.');
  if (normalized === '..' || normalized.startsWith('../')) throw Object.assign(new Error('Path is outside the library'), { status: 403 });
  return normalized === '.' ? '' : normalized;
}

export async function resolveInside(input = '') {
  const relative = cleanRelative(input);
  const root = await fs.realpath(/*turbopackIgnore: true*/ ROOT);
  const target = path.resolve(root, relative || '.');
  if (target !== root && !target.startsWith(root + path.sep)) throw Object.assign(new Error('Path is outside the library'), { status: 403 });
  const real = await fs.realpath(/*turbopackIgnore: true*/ target);
  if (real !== root && !real.startsWith(root + path.sep)) throw Object.assign(new Error('Symlinks outside the library are not served'), { status: 403 });
  const hostRoot = process.env.HOST_DOCS_ROOT || '';
  if (blockedPath(hostRoot, relative) || blockedPath(hostRoot, path.relative(root, real))) throw Object.assign(new Error('System folders are not shown'), { status: 403 });
  return { root, target: real, relative };
}

export function classify(name, isDirectory) {
  if (isDirectory) return 'folder';
  if (IMAGE_TYPES.has(path.extname(name).toLowerCase())) return 'image';
  const extension = path.extname(name).toLowerCase();
  if (['.md', '.mdx', '.mdoc', '.markdown', '.rst', '.adoc'].includes(extension) || ['README', 'README.md'].includes(name.toUpperCase())) return 'markdown';
  if (isReadableText(name)) return 'code';
  return 'file';
}
