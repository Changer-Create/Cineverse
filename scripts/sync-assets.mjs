// Normalize line endings so Windows worktrees and the Pages deploy agree on versions.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const managed = /((?:src|href)=")(features\/[\w-]+\.js|styles\/[\w-]+\.css|app-(?:main|state-storage)-v1\.js|app-shell-v1\.css|content-center-runtime-v1\.js)(?:\?v=[^"]*)?"/g;

function versioned(_, prefix, file) {
  const text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const version = createHash('sha256').update(text).digest('hex').slice(0, 12);
  return `${prefix}${file}?v=${version}"`;
}

for (const entry of ['index.html', 'admin-console.html']) {
  const original = readFileSync(entry, 'utf8');
  const updated = original.replace(managed, versioned);
  if (updated === original) continue;
  if (process.argv.includes('--write')) {
    writeFileSync(entry, updated);
    console.log(`Updated asset versions in ${entry}.`);
  } else {
    console.error('Asset versions are stale. Run node scripts/sync-assets.mjs --write.');
    process.exitCode = 1;
  }
}
