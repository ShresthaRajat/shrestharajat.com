'use strict';

// Flip to true once https://map.shrestharajat.com is live.
const MAP_LIVE = false;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

// Small seeded generator, so the drawings are the same on every visit.
function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Invented path lines: loops and out-and-back walks from a shared home point.
function drawMapPlaceholder(figure) {
  const rnd = random(27);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 600 400');
  svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  svg.setAttribute('aria-hidden', 'true');
  const add = (d, cls) => {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    path.setAttribute('class', cls);
    svg.append(path);
  };
  let grid = '';
  for (let x = 50; x < 600; x += 100) grid += `M${x} 0V400`;
  for (let y = 50; y < 400; y += 100) grid += `M0 ${y}H600`;
  add(grid, 'grid');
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
    add(d, i % 7 === 3 ? 'track track-main' : i % 11 === 9 ? 'track track-white' : 'track');
  }
  figure.replaceChildren(svg);
}

function setUpMap() {
  const figure = document.getElementById('map-figure');
  if (!MAP_LIVE) return drawMapPlaceholder(figure);
  document.getElementById('map-badge').remove();
  // The card only links to the map once it exists.
  const link = el('a', 'stretch', 'Map');
  link.href = 'https://map.shrestharajat.com';
  link.rel = 'noopener';
  document.getElementById('map-title').replaceChildren(link);
  figure.closest('.card').classList.add('card-live');
  const frame = el('iframe');
  frame.title = 'Map of everywhere I have walked, run and ridden';
  frame.loading = 'lazy';
  frame.src = 'https://map.shrestharajat.com/?embed=1';
  figure.append(frame);
}

// Static contour background: marching squares over smoothed value noise.
function drawContours() {
  const canvas = document.getElementById('contours');
  const ctx = canvas.getContext('2d');
  const width = window.innerWidth;
  const height = Math.max(window.innerHeight, screen.height);
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = width * scale;
  canvas.height = height * scale;
  canvas.style.width = width + 'px';
  canvas.style.height = height + 'px';
  ctx.scale(scale, scale);

  const rnd = random(85);
  const table = Array.from({ length: 4096 }, rnd);
  const at = (x, y) => table[((y & 63) << 6) | (x & 63)];
  const ease = (t) => t * t * (3 - 2 * t);
  const noise = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const u = ease(x - xi), v = ease(y - yi);
    const top = at(xi, yi) * (1 - u) + at(xi + 1, yi) * u;
    const bottom = at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u;
    return top * (1 - v) + bottom * v;
  };
  const step = 9;
  const cols = Math.ceil(width / step) + 1;
  const rows = Math.ceil(height / step) + 1;
  const field = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = (i * step) / 300, y = (j * step) / 300;
      field.push(noise(x, y) * 0.75 + noise(x * 2.3 + 11, y * 2.3 + 7) * 0.25);
    }
  }

  // Deep red field, glowing index contours every fifth level, one dim white line.
  const css = getComputedStyle(document.documentElement);
  const colour = (name) => css.getPropertyValue(name).trim();
  const red = colour('--accent'), deep = colour('--contour'), white = colour('--ink');
  ctx.lineCap = 'round';
  // A faint square grid under the contours.
  ctx.strokeStyle = white;
  ctx.globalAlpha = 0.03;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 40.5; x < width; x += 80) { ctx.moveTo(x, 0); ctx.lineTo(x, height); }
  for (let y = 40.5; y < height; y += 80) { ctx.moveTo(0, y); ctx.lineTo(width, y); }
  ctx.stroke();
  for (let n = 1; n < 20; n++) {
    const level = n / 20;
    const index = n % 5 === 0;
    const marked = n === 12;
    ctx.strokeStyle = marked ? white : index ? red : deep;
    ctx.globalAlpha = marked ? 0.28 : index ? 0.7 : 1;
    ctx.lineWidth = index ? 1.3 : 1;
    ctx.shadowColor = red;
    ctx.shadowBlur = index ? 5 * scale : 0;
    ctx.beginPath();
    for (let j = 0; j < rows - 1; j++) {
      for (let i = 0; i < cols - 1; i++) {
        const k = j * cols + i;
        const a = field[k], b = field[k + 1], c = field[k + cols + 1], d = field[k + cols];
        const pts = [];
        const cross = (p, q, x1, y1, x2, y2) => {
          if (p > level === q > level) return;
          const t = (level - p) / (q - p);
          pts.push([(i + x1 + (x2 - x1) * t) * step, (j + y1 + (y2 - y1) * t) * step]);
        };
        cross(a, b, 0, 0, 1, 0);
        cross(b, c, 1, 0, 1, 1);
        cross(d, c, 0, 1, 1, 1);
        cross(a, d, 0, 0, 0, 1);
        for (let p = 0; p + 1 < pts.length; p += 2) {
          ctx.moveTo(...pts[p]);
          ctx.lineTo(...pts[p + 1]);
        }
      }
    }
    ctx.stroke();
  }
}

// 404.html loads this file for the contour background only.
if (document.getElementById('map-figure')) {
  setUpMap();
  document.getElementById('year').textContent = new Date().getFullYear();
}
// The backdrop can wait until the page has painted.
const afterPaint = window.requestIdleCallback
  ? (fn) => requestIdleCallback(fn, { timeout: 500 })
  : (fn) => requestAnimationFrame(() => setTimeout(fn));
afterPaint(drawContours);

let lastWidth = window.innerWidth;
let timer;
window.addEventListener('resize', () => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (window.innerWidth === lastWidth) return;
    lastWidth = window.innerWidth;
    drawContours();
  }, 200);
});
