// A project's latest build: the newest file where it says its builds land (a folder), or that one file.
import fs from 'node:fs';
import path from 'node:path';

export function latestBuild(cwd, where) {
  if (!where) return null;
  const target = path.resolve(cwd, where);
  try {
    const info = (file) => { const s = fs.statSync(file); return { file, size: s.size, at: s.mtimeMs }; };
    if (fs.statSync(target).isFile()) return info(target);
    const files = fs.readdirSync(target).filter((n) => !n.startsWith('.')).map((n) => path.join(target, n)).filter((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } });
    return files.map(info).sort((a, b) => b.at - a.at)[0] || null;
  } catch { return null; }
}
