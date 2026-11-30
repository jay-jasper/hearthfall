// Fails the build if an analytics vendor key or client is checked in.
// The needles are stored encoded so this file does not contain them.
// docs/ is skipped: the plan names the ban. Everything else, including the lockfile, is scanned.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const needles = [Buffer.from('cGhjXw==', 'base64').toString(), Buffer.from('cG9zdGhvZw==', 'base64').toString()];
const skip = new Set(['node_modules', 'dist', '.git', 'docs', 'coverage']);
const root = new URL('..', import.meta.url).pathname;

const hits = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    if (skip.has(name)) continue;
    const path = join(dir, name);
    const stat = statSync(path);
    if (stat.isDirectory()) {
      walk(path);
      continue;
    }
    if (stat.size > 2_000_000) continue;
    let text;
    try {
      text = readFileSync(path, 'utf8');
    } catch {
      continue;
    }
    for (const needle of needles) {
      if (text.includes(needle)) hits.push(`${relative(root, path)} contains a banned analytics token`);
    }
  }
};

walk(root);
if (hits.length > 0) {
  console.error(hits.join('\n'));
  process.exit(1);
}
console.log('analytics check ok');
