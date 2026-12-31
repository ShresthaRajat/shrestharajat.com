// Pre-render the drawings that must work without JavaScript:
//   assets/map-lines.svg  invented path lines on the map card
//   assets/contours.svg   page backdrop, only used when scripts are off
// Run after changing colours or drawContours(): node scripts/build-fallbacks.mjs
import { readFile, writeFile } from 'node:fs/promises';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const read = (f) => readFile(new URL(f, root), 'utf8');
const css = await read('styles.css');
const colour = (name) => {
  const value = css.match(new RegExp(`\\s${name}:\\s*([^;]+);`))[1].trim();
  const ref = value.match(/^var\((--[\w-]+)\)$/);
  return ref ? colour(ref[1]) : value;
};

// Drop points that sit within `tolerance` of the line joining their neighbours.
function simplify(points, tolerance = 0.8) {
  if (points.length < 3) return points;
  const [ax, ay] = points[0], [bx, by] = points[points.length - 1];
  const len = Math.hypot(bx - ax, by - ay);
  let far = 0, at = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const d = len ? Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / len : Math.hypot(x - ax, y - ay);
    if (d > far) { far = d; at = i; }
  }
  if (far <= tolerance) return [points[0], points[points.length - 1]];
  return [...simplify(points.slice(0, at + 1), tolerance).slice(0, -1), ...simplify(points.slice(at), tolerance)];
}

// Join loose segments into polylines, to keep the file small.
function chain(segments) {
  const key = (p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
  const ends = new Map();
  for (const s of segments) for (const p of s) ends.set(key(p), [...(ends.get(key(p)) || []), s]);
  const used = new Set();
  const lines = [];
  for (const first of segments) {
    if (used.has(first)) continue;
    used.add(first);
    const line = [...first];
    for (let pass = 0; pass < 2; pass++) {
      for (;;) {
        const tail = key(line[line.length - 1]);
        const next = ends.get(tail).find((s) => !used.has(s));
        if (!next) break;
        used.add(next);
        line.push(key(next[0]) === tail ? next[1] : next[0]);
      }
      line.reverse();
    }
    lines.push(line);
  }
  return lines;
}

// Run main.js against a stand-in canvas that records what it strokes.
async function contours(width, height) {
  const layers = [];
  let segments = [], from;
  const ctx = {
    scale() {}, createLinearGradient() {},
    beginPath() { segments = []; },
    moveTo(x, y) { from = [x, y]; },
    lineTo(x, y) { segments.push([from, [x, y]]); },
    stroke() { layers.push({ colour: this.strokeStyle, alpha: this.globalAlpha, width: this.lineWidth, segments }); },
  };
  const canvas = { style: {}, getContext: () => ctx };
  const window = { innerWidth: width, innerHeight: height, addEventListener() {}, requestIdleCallback: (fn) => fn() };
  vm.runInNewContext(await read('main.js'), {
    window, screen: { height }, requestIdleCallback: window.requestIdleCallback,
    document: { documentElement: {}, getElementById: (id) => (id === 'contours' ? canvas : null) },
    getComputedStyle: () => ({ getPropertyValue: colour }),
    setTimeout, clearTimeout,
  });
  const paths = layers.map((l) => {
    const d = chain(l.segments)
      .map((line) => 'M' + simplify(line).map((p) => p.map(Math.round).join(' ')).join('L'))
      .join('');
    return `<path d="${d}" stroke="${l.colour}" stroke-opacity="${l.alpha}" stroke-width="${l.width}"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none" stroke-linecap="round">${paths.join('')}</svg>\n`;
}

// Small seeded generator, so the drawing is the same on every run.
function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Invented path lines (not real tracks): walks from a shared home point.
function mapLines() {
  const rnd = random(27);
  let grid = '';
  for (let x = 50; x < 600; x += 100) grid += `M${x} 0V400`;
  for (let y = 50; y < 400; y += 100) grid += `M0 ${y}H600`;
  const paths = [`<path d="${grid}" stroke="${colour('--line')}" stroke-width=".8" opacity=".7"/>`];
  for (let i = 0; i < 26; i++) {
    let x = 290 + (rnd() - 0.5) * 40;
    let y = 205 + (rnd() - 0.5) * 40;
    let heading = (i / 26) * Math.PI * 2;
    const turn = (rnd() - 0.5) * 0.14;
    const steps = 25 + Math.floor(rnd() * 40);
    let d = `M${x.toFixed(1)} ${y.toFixed(1)}`;
    for (let s = 0; s < steps; s++) {
      heading += turn + (rnd() - 0.5) * 0.9;
      x += Math.cos(heading) * 7;
      y += Math.sin(heading) * 6;
      d += `L${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    const style = i % 7 === 3 ? `stroke="${colour('--accent')}" stroke-width="2.2" filter="url(#glow)"`
      : i % 11 === 9 ? `stroke="${colour('--ink')}" stroke-width="1.2" opacity=".75"`
        : `stroke="${colour('--dim')}" stroke-width="1.4"`;
    paths.push(`<path d="${d}" ${style}/>`);
  }
  const glow = `<filter id="glow" filterUnits="userSpaceOnUse" x="0" y="0" width="600" height="400"><feDropShadow dx="0" dy="0" stdDeviation="2.5" flood-color="${colour('--accent')}"/></filter>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 400" preserveAspectRatio="xMidYMid slice" fill="none" stroke-linecap="round" stroke-linejoin="round">${glow}${paths.join('')}</svg>\n`;
}

await writeFile(new URL('assets/map-lines.svg', root), mapLines());
await writeFile(new URL('assets/contours.svg', root), await contours(1440, 900));
