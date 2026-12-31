'use strict';

// Small seeded generator, so the drawings are the same on every visit.
function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A frame that cannot be reached would cover the drawing with a browser error page: take it away.
function checkMap() {
  const src = document.getElementById('map-frame').src;
  fetch(src, { mode: 'no-cors', referrerPolicy: 'no-referrer' }).catch(() => document.getElementById('map-frame').remove());
}

// The Map card's view buttons. For each, the map's names for it, best first; the last is one the map had before it could announce its views.
const MAP_VIEWS = { uk: ['uk'], london: ['london', 'uk'], kathmandu: ['ktm', 'nepal'] };

function mapViews() {
  const group = document.getElementById('map-views');
  let frame = document.getElementById('map-frame');
  let origin = 'https://map.shrestharajat.com';
  let announced = null; // view names from the current frame's map-ready message
  let chosen = null;    // the button last clicked
  let showing = 'uk';   // the view name last given to the map

  // A new element, not a new src: that would add a step to the Back button.
  const load = (name) => {
    const next = frame.cloneNode();
    next.src = `${origin}/?embed=1&view=${name}`;
    frame.replaceWith(next);
    frame = next;
    announced = null;
    showing = name;
  };
  const best = (key) => announced && MAP_VIEWS[key].find((name) => announced.includes(name));
  const pan = (name) => {
    frame.contentWindow.postMessage({ type: 'view', to: name }, origin);
    showing = name;
  };

  // ?map=http://localhost:1234 tries a local copy of the map, on a local preview only.
  const local = ['localhost', '127.0.0.1'];
  const override = new URLSearchParams(location.search).get('map');
  if (override && local.includes(location.hostname)) {
    try {
      const url = new URL(override);
      if (local.includes(url.hostname)) {
        origin = url.origin;
        load(showing);
      }
    } catch (e) { console.warn('Ignoring ?map=', e.message); }
  }

  window.addEventListener('message', (event) => {
    if (event.origin !== origin || event.source !== frame.contentWindow) return;
    if (event.data?.type !== 'map-ready' || !Array.isArray(event.data.views)) return;
    announced = event.data.views;
    // A click made while the map was loading may now have a closer view.
    const name = chosen && best(chosen);
    if (name && name !== showing) pan(name);
  });

  group.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button || !frame.isConnected) return;
    chosen = button.dataset.view;
    for (const other of group.children) other.setAttribute('aria-pressed', other === button);
    const name = best(chosen);
    if (name) pan(name);
    else load(MAP_VIEWS[chosen].at(-1));
  });
  group.hidden = false;
}

// A card whose picture (.mutes) is grey until the card (.wakes) is used. CSS colours it on hover and focus;
// this keeps it coloured once it has been used: until the cursor leaves it, or on touch until it leaves the screen. Returns the waking function.
function wakeOnUse(card) {
  const wake = () => card.classList.add('awake');
  card.addEventListener('pointerdown', wake);
  card.addEventListener('click', wake);
  // With a mouse, colour lasts only while the cursor is over the card.
  card.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse') card.classList.remove('awake'); });
  // Nothing is heard from inside a cross-origin frame, but focus moving into it blurs this window.
  window.addEventListener('blur', () => setTimeout(() => {
    const focused = document.activeElement;
    if (focused?.tagName === 'IFRAME' && card.contains(focused)) wake();
  }));
  if (!window.IntersectionObserver) return wake;
  new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) card.classList.remove('awake');
  }).observe(card);
  // Touch screens have no hover: colour also comes once the panel has sat fully in view, unscrolled.
  if (window.matchMedia('(pointer: coarse)').matches) {
    let timer;
    const settle = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const box = card.querySelector('.figure').getBoundingClientRect();
        if (box.top >= 0 && box.bottom <= window.innerHeight) wake();
      }, 1500);
    };
    window.addEventListener('scroll', settle, { passive: true });
    window.addEventListener('resize', settle);
    settle();
  }
  return wake;
}

// Milestones below the fold fade in as they arrive. Without this they just show.
function revealMilestones() {
  if (!window.IntersectionObserver || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const seen = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      target.classList.remove('waiting');
      seen.unobserve(target);
    }
  });
  for (const item of document.querySelectorAll('.timeline li')) {
    if (item.getBoundingClientRect().top < window.innerHeight) continue;
    item.classList.add('waiting');
    seen.observe(item);
  }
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

  // Warm black-on-black field, crimson index contours every fifth level.
  const css = getComputedStyle(document.documentElement);
  const colour = (name) => css.getPropertyValue(name).trim();
  const red = colour('--accent'), dark = colour('--contour'), grey = colour('--line-hover'), white = colour('--ink');
  ctx.lineCap = 'round';
  // A faint square grid under the contours.
  ctx.strokeStyle = white;
  ctx.globalAlpha = 0.022;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 40.5; x < width; x += 80) { ctx.moveTo(x, 0); ctx.lineTo(x, height); }
  for (let y = 40.5; y < height; y += 80) { ctx.moveTo(0, y); ctx.lineTo(width, y); }
  ctx.stroke();
  for (let n = 1; n < 20; n++) {
    const level = n / 20;
    const index = n % 5 === 0;
    const marked = n === 12;
    ctx.strokeStyle = index ? red : marked ? grey : dark;
    ctx.globalAlpha = index ? 0.7 : 1;
    ctx.lineWidth = 1;
    ctx.shadowColor = red;
    ctx.shadowBlur = index ? scale : 0;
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
  mapViews();
  wakeOnUse(document.querySelector('.card-map'));
  wakeOnUse(document.querySelector('.card-flood'));
  checkMap();
  revealMilestones();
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
