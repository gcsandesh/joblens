// Run before every push: fails if a Gemini key or a .env file would be committed.
// Checks files git would track (falls back to walking the tree if this is not a git repo yet).
import { execSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SKIP = new Set(['node_modules', '.next', '.git']);
function walk(d, out = []) {
  for (const f of readdirSync(d)) {
    if (SKIP.has(f)) continue;
    const p = join(d, f);
    statSync(p).isDirectory() ? walk(p, out) : out.push(p);
  }
  return out;
}
let files;
try {
  files = execSync('git ls-files --cached --others --exclude-standard', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean);
} catch {
  files = walk('.').filter((f) => !/^\.env(\..+)?$/.test(f) || f === '.env.example');
}
const bad = [];
for (const f of files) {
  if (/(^|\/)\.env(\.(?!example$)[^/]+)?$/.test(f)) bad.push(`${f}: env file would be committed`);
  let text = '';
  try { text = readFileSync(f, 'utf8'); } catch { continue; }
  if (/AIza[0-9A-Za-z_-]{35}/.test(text)) bad.push(`${f}: looks like a Google API key`);
}
if (bad.length) {
  console.error('Leak check FAILED:\n' + bad.join('\n'));
  process.exit(1);
}
console.log(`Leak check ok (${files.length} files)`);
