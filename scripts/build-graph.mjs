// Snapshot the blog's note graph into assets/graph.json (titles and links only, no note text).
// Run: node scripts/build-graph.mjs
import { writeFile } from 'node:fs/promises';

const SOURCE = 'https://blog.shrestharajat.com/static/contentIndex.json';
// The home page and working lists are not articles.
const EXCLUDE = /^(index|tags\/.*)$|(^|\/)(todo|appraisal)$/i;

const res = await fetch(SOURCE);
if (!res.ok) throw new Error(`${SOURCE}: HTTP ${res.status}`);
const index = await res.json();

const slugs = Object.keys(index).filter((s) => !EXCLUDE.test(s)).sort();
const id = new Map(slugs.map((s, i) => [s, i]));
const nodes = slugs.map((slug) => ({
  slug,
  title: index[slug].title || slug.split('/').pop(),
  folder: slug.includes('/') ? slug.split('/')[0] : '',
}));

const seen = new Set();
const edges = [];
for (const slug of slugs) {
  for (const target of index[slug].links || []) {
    const a = id.get(slug);
    const b = id.get(target); // dangling and tag links have no id
    if (b === undefined || a === b) continue;
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    if (seen.has(key)) continue;
    seen.add(key);
    edges.push([a, b]);
  }
}

await writeFile(new URL('../assets/graph.json', import.meta.url), JSON.stringify({ nodes, edges }) + '\n');
console.log(`${nodes.length} nodes, ${edges.length} edges`);
