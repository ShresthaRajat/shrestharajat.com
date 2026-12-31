// Writes a redirect stub at every old blog address on the apex, pointing at blog.shrestharajat.com.
// Run: node scripts/build-redirects.mjs [--sitemap <file>] [--content-index <file>]
// (the options read saved copies instead of fetching, e.g. when local DNS fails).
//
// GitHub Pages cannot send 301s. For moving ranking signals to the new address the usual
// guidance is a canonical link plus an instant meta refresh, and NOT noindex: noindex asks
// search engines to drop the page, which contradicts the canonical and can lose the signal.
//
// Layout, matching how Pages resolves the old URLs:
//   note or tag      /a/b   -> a/b.html
//   folder listing   /a/    -> a/index.html   (/a redirects to /a/)
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const BLOG = 'https://blog.shrestharajat.com';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MANIFEST = join(ROOT, 'scripts/redirects-manifest.json');
// The landing site's own files and folders: never written over.
const RESERVED = ['index.html', '404.html', 'assets', 'scripts', 'robots.txt', 'sitemap.xml', 'cname', 'readme.md'];
// Not redirected: the feed and crawler files, and the to-do list and its tags.
const EXCLUDE = /^(index\.xml|sitemap\.xml|robots\.txt|(tags\/)?todo(\.html)?)$/i;

const { values: args } = parseArgs({
  options: { sitemap: { type: 'string' }, 'content-index': { type: 'string' } },
});

async function load(file, path) {
  if (file) return readFile(file, 'utf8');
  const res = await fetch(BLOG + path);
  if (!res.ok) throw new Error(`${BLOG + path}: HTTP ${res.status}`);
  return res.text();
}

const xml = await load(args.sitemap, '/sitemap.xml');
const index = JSON.parse(await load(args['content-index'], '/static/contentIndex.json'));

const decodeXml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');
const encodePath = (p) => p.split('/').map(encodeURIComponent).join('/').replace(/%2B/g, '+');

// Decoded path (the file name Pages matches) -> { file, url }.
const pages = new Map();
const skipped = [];
function add(path, url, folder = false) {
  const bare = path.replace(/\/$/, '');
  if (!bare || EXCLUDE.test(bare)) return;
  const file = folder ? `${bare}/index.html` : `${bare}.html`;
  const parts = file.split('/');
  if (parts.some((p) => p === '' || p.startsWith('.') || p.includes('\\'))) {
    skipped.push(`${url} (unsafe file name)`);
  } else if (RESERVED.includes(parts[0].toLowerCase())) {
    skipped.push(`${url} (collides with the landing site)`);
  } else {
    pages.set(file, { file, url });
  }
}

// Notes, from the sitemap.
const locs = [...xml.matchAll(/<loc>\s*([^<]*?)\s*<\/loc>/g)].map((m) => new URL(decodeXml(m[1])));
if (locs.length < 2) throw new Error('Sitemap has no pages: leaving the existing stubs alone.');
const notes = locs.map((u) => ({ url: u.href, path: decodeURIComponent(u.pathname.slice(1)) }))
  .filter((n) => n.path && n.path !== 'index');
for (const { path, url } of notes) add(path, url, path.endsWith('/'));

// Folder listings: the sitemap leaves them out, so take every parent of a note.
for (const { path } of notes) {
  const parts = path.replace(/\/$/, '').split('/');
  for (let i = 1; i < parts.length; i++) {
    const folder = parts.slice(0, i).join('/');
    add(folder, `${BLOG}/${encodePath(folder)}/`, true);
  }
}

// Tag pages: also left out of the sitemap. Spelled the way Quartz spells tag addresses.
const tagSlug = (t) => t.replace(/\s/g, '-').replace(/&/g, '-and-').replace(/%/g, '-percent')
  .replace(/[?#]/g, '');
const uses = new Map();
for (const [slug, note] of Object.entries(index)) {
  if (EXCLUDE.test(slug)) continue; // tags used only on the to-do list have nothing to move
  const own = new Set();
  for (const tag of note.tags || []) {
    const parts = tagSlug(tag).split('/');
    parts.forEach((_, i) => own.add(parts.slice(0, i + 1).join('/')));
  }
  for (const tag of own) uses.set(tag, (uses.get(tag) || 0) + 1);
}
// Tags differing only in case would be one file on macOS: keep the most used spelling.
// 404.html still forwards the others.
const spelt = new Map();
for (const [tag] of [...uses].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))) {
  const key = tag.toLowerCase();
  if (spelt.has(key)) {
    if (!EXCLUDE.test(`tags/${tag}`)) {
      skipped.push(`${BLOG}/tags/${encodePath(tag)} (differs only in case from ${spelt.get(key)})`);
    }
    continue;
  }
  spelt.set(key, tag);
  add(`tags/${tag}`, `${BLOG}/tags/${encodePath(tag)}`);
}
if (spelt.size) add('tags', `${BLOG}/tags/`, true);

// The same clash between any other two addresses would silently lose one.
const seen = new Map();
for (const file of pages.keys()) {
  const key = file.normalize('NFC').toLowerCase();
  if (seen.has(key)) throw new Error(`${file} and ${seen.get(key)} are the same file on macOS`);
  seen.set(key, file);
}

// The script reads the address from the link, which keeps long stubs small.
const stub = ({ url }) => {
  const last = decodeURIComponent(new URL(url).pathname.replace(/\/$/, '').split('/').pop());
  const href = escapeHtml(url);
  return `<!doctype html>
<meta charset="utf-8">
<title>Moved — ${escapeHtml(last)}</title>
<link rel="canonical" href="${href}">
<meta http-equiv="refresh" content="0; url=${href}">
<a href="${href}">This page has moved</a>
<script>location.replace(document.links[0].href+location.search+location.hash)</script>
`;
};

// Clear the last run's stubs first, so removed pages disappear.
const old = existsSync(MANIFEST) ? JSON.parse(await readFile(MANIFEST, 'utf8')) : [];
for (const file of old) {
  if (file.split('/').includes('..') || RESERVED.includes(file.split('/')[0].toLowerCase())) {
    throw new Error(`Refusing to delete ${file}`);
  }
  await rm(join(ROOT, file), { force: true });
  for (let dir = dirname(file); dir !== '.'; dir = dirname(dir)) {
    try { await rmdir(join(ROOT, dir)); } catch { break; }
  }
}

const written = [];
let bytes = 0;
let largest = 0;
for (const page of [...pages.values()].sort((a, b) => (a.file < b.file ? -1 : 1))) {
  const target = join(ROOT, page.file);
  if (existsSync(target)) {
    skipped.push(`${page.url} (${page.file} already exists and is not a stub)`);
    continue;
  }
  const html = stub(page);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, html);
  written.push(page.file);
  bytes += Buffer.byteLength(html);
  largest = Math.max(largest, Buffer.byteLength(html));
}
await writeFile(MANIFEST, JSON.stringify(written, null, 1) + '\n');

console.log(`${written.length} stubs, ${bytes} bytes (largest ${largest})`);
if (skipped.length) console.log(`Skipped:\n  ${skipped.join('\n  ')}`);
