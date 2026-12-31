'use strict';

// Flip to true once https://map.shrestharajat.com is live.
const MAP_LIVE = false;

// One object per card. The first link is the main one. kind is 'Live' or 'Code'.
// Give a card a screenshot with image (16:10) and alt, or else a drawing with motif.
// lineArt: true inks a black-on-white image for the dark theme.
const PROJECTS = [
  { name: 'aaLu-Pannu', blurb: 'A Minecraft world rendered with Overviewer, to pan and zoom in the browser.', tag: 'Minecraft Overviewer', kind: 'Live',
    image: 'assets/shots/aalu-pannu.webp', alt: 'Isometric render of the Minecraft world: forest, lakes and rocky ground on a floating slab.',
    links: [['Open the world map', 'https://shrestharajat.github.io/aaLu-Pannu/'], ['Code', 'https://github.com/ShresthaRajat/aaLu-Pannu']] },
  { name: 'mazer', blurb: 'A maze generator in Flask and MongoDB, with tests, CI and Docker.', tag: 'Python', kind: 'Code',
    image: 'assets/shots/mazer.webp', alt: 'A square maze of nested black walls, produced by mazer.', lineArt: true,
    links: [['Repository', 'https://github.com/ShresthaRajat/mazer']] },
  { name: 'Cheppu Travels', blurb: 'A responsive website for a travel company planning trips around Nepal.', tag: 'HTML, CSS, JS', kind: 'Live',
    image: 'assets/shots/cheppu-travels.webp', alt: 'Cheppu Travels home page: the headline Some places stay with you over a mountain valley.',
    links: [['chepputravels.com', 'https://chepputravels.com'], ['Code', 'https://github.com/ShresthaRajat/chepputravels']] },
  { name: '8-puzzle solver', blurb: 'Solves the sliding 8-puzzle with a breadth-first search. An exercise in learning TypeScript.', tag: 'TypeScript', kind: 'Code',
    motif: 'puzzle',
    links: [['Repository', 'https://github.com/ShresthaRajat/8puzzle_Ts']] },
  { name: 'Infrastructure as code', blurb: 'Two Terraform demos: Nginx on AWS EC2, and a Flask app with Docker and Kubernetes.', tag: 'Terraform', kind: 'Code',
    motif: 'infra',
    links: [['terraform101', 'https://github.com/ShresthaRajat/terraform101'], ['terraform-k8-flask-demo', 'https://github.com/ShresthaRajat/terraform-k8-flask-demo']] },
  { name: 'Open source', blurb: 'Small merged pull requests: library definitions for CodersRank, and my entry on two Nepali developer community listings.', tag: 'Pull requests', kind: 'Code',
    motif: 'merge',
    links: [['CodersRank: PyQt', 'https://github.com/codersrank-org/libraries/pull/63'], ['GraphQL', 'https://github.com/codersrank-org/libraries/pull/62'], ['Graphene', 'https://github.com/codersrank-org/libraries/pull/61'], ['PythonNepal', 'https://github.com/PythonNepal/pythonnepal.github.io/pull/62'], ['nepal-it-pool', 'https://github.com/ujwaldhakal/nepal-it-pool/pull/45']] },
];

// Line drawings for cards without a screenshot, on a 320 x 200 sheet.
const tile = (n, i) => {
  const x = 88 + (i % 3) * 50, y = 28 + Math.floor(i / 3) * 50;
  return `<rect class="${n ? 'ln' : 'gap'}" x="${x}" y="${y}" width="44" height="44"/>` +
    (n ? `<text x="${x + 22}" y="${y + 28}">${n}</text>` : '');
};
const host = (x) => `<rect class="ln" x="${x}" y="114" width="60" height="30"/>` +
  `<path class="ln" d="M${x + 10} 124h24M${x + 10} 134h24"/>` +
  `<circle class="dot" cx="${x + 48}" cy="129" r="3"/><circle class="dot" cx="${x + 30}" cy="166" r="4"/>`;
const commit = ([x, y]) => `<circle class="dot" cx="${x}" cy="${y}" r="6"/>`;
const MOTIFS = {
  puzzle: [1, 2, 3, 4, 0, 6, 7, 5, 8].map(tile).join(''),
  infra: '<path class="ln" d="M160 52V84M70 114V84H250V114M160 84V114M70 144V166M160 144V166M250 144V166"/>' +
    '<rect class="hot" x="136" y="24" width="48" height="28"/>' + [40, 130, 220].map(host).join(''),
  merge: '<path class="ln" d="M20 140H300M70 140C100 140 100 70 130 70H190C220 70 220 140 250 140M110 140C135 140 135 172 160 172H200"/>' +
    [[30, 140], [70, 140], [110, 140], [185, 140], [295, 140], [140, 70], [185, 70], [180, 172]].map(commit).join('') +
    '<circle class="hot" cx="250" cy="140" r="10"/>',
};

// The media slot at the head of a project cell.
function media(p) {
  const box = el('div', p.lineArt ? 'thumb line-art' : 'thumb');
  if (p.image) {
    const img = el('img');
    Object.assign(img, { width: 800, height: 500, loading: 'lazy', decoding: 'async', alt: p.alt || '' });
    img.src = p.image;
    box.append(img);
  } else {
    box.innerHTML = `<svg viewBox="0 0 320 200" aria-hidden="true">${MOTIFS[p.motif] || ''}</svg>`;
  }
  return box;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function renderProjects() {
  const list = document.getElementById('projects');
  for (const p of PROJECTS) {
    const item = el('li');
    const links = el('p', 'links');
    for (const [label, url] of p.links) {
      const a = el('a', '', label);
      a.href = url;
      a.rel = 'noopener';
      links.append(a);
    }
    const meta = el('p', 'meta');
    meta.append(el('span', '', p.tag), el('span', 'kind-' + p.kind.toLowerCase(), p.kind));
    item.append(media(p), el('h3', '', p.name), el('p', '', p.blurb), links, meta);
    list.append(item);
  }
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
    add(d, i % 7 === 3 ? 'track track-main' : 'track');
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
  const scale = window.devicePixelRatio || 1;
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

  // Lime-to-cyan field, brighter index contours every fifth level, one magenta line.
  const css = getComputedStyle(document.documentElement);
  const colour = (name) => css.getPropertyValue(name).trim();
  const blend = ctx.createLinearGradient(0, 0, width, Math.min(height, width * 1.2));
  blend.addColorStop(0.25, colour('--accent'));
  blend.addColorStop(0.95, colour('--cyan'));
  const hot = colour('--hot');
  ctx.lineCap = 'round';
  for (let n = 1; n < 20; n++) {
    const level = n / 20;
    const index = n % 5 === 0;
    const marked = n === 12;
    ctx.strokeStyle = marked ? hot : blend;
    ctx.globalAlpha = marked ? 0.85 : index ? 0.6 : 0.22;
    ctx.lineWidth = marked || index ? 1.6 : 1;
    ctx.shadowColor = marked ? hot : colour('--accent');
    ctx.shadowBlur = marked ? 12 * scale : index ? 6 * scale : 0;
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
if (document.getElementById('projects')) {
  renderProjects();
  setUpMap();
  document.getElementById('year').textContent = new Date().getFullYear();
}
drawContours();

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
