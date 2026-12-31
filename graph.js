'use strict';

// Note graph for the blog card (the lead one): a small hand-rolled force layout on a canvas.
// Data comes from scripts/build-graph.mjs. The static SVG stays if anything fails.
(async () => {
  // Same ?v= as this script's own URL, so the data is refreshed with the code.
  const version = document.currentScript ? new URL(document.currentScript.src).search : '';
  const panel = document.getElementById('graph');
  if (!panel || !window.ResizeObserver || !window.IntersectionObserver) return;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Show the text parts before the data arrives, so nothing jumps when it does.
  const extras = [document.getElementById('graph-hint'), document.getElementById('top-notes')];
  const show = (on) => { for (const e of extras) e.hidden = !on; };
  show(true);

  let data;
  try {
    const res = await fetch('assets/graph.json' + version);
    if (res.ok) data = await res.json();
  } catch {
    // Offline or bad JSON: fall through to the static drawing.
  }
  if (!data?.nodes?.length || !data.edges) return show(false);

  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `Graph of ${data.nodes.length} linked notes on the blog. The most connected notes are listed as links below.`);

  // Folders by size; the biggest five get their own tone.
  const counts = {};
  for (const n of data.nodes) if (n.folder) counts[n.folder] = (counts[n.folder] || 0) + 1;
  const top = Object.keys(counts).sort((a, b) => counts[b] - counts[a]).slice(0, 5);

  // g is the colour group; 0 is everything outside the top folders.
  const nodes = data.nodes.map((n, i) => ({
    ...n, i, g: top.indexOf(n.folder) + 1, deg: 0, near: new Set(), vx: 0, vy: 0, x: 0, y: 0,
  }));
  const edges = data.edges.map(([a, b]) => {
    const s = nodes[a], t = nodes[b];
    s.deg++; t.deg++;
    s.near.add(t); t.near.add(s);
    return [s, t];
  });
  for (const n of nodes) n.r = 2.4 + Math.sqrt(n.deg) * 1.15;

  // Fixed start: a sunflower spiral, grouped by folder, so every visit looks alike.
  [...nodes].sort((a, b) => a.g - b.g || a.i - b.i).forEach((n, k) => {
    const radius = 13 * Math.sqrt(k + 0.5), angle = k * 2.39996;
    n.x = radius * Math.cos(angle) * 1.4;
    n.y = radius * Math.sin(angle);
  });

  let width = 0, height = 0, scale = 1, tx = 0, ty = 0, home = 0;
  let alpha = 1;
  let autoFit = true, visible = false, frame = 0;
  let aspect = 1.6; // the panel's width over its height, which the layout takes after
  let hover = null, dragged = null;
  let picked = null; // the dot selected by a first tap
  let colours = {};
  let tone = 0; // 0 is the idle greys, 1 the folder colours
  let last = 0; // time of the previous frame, for the fade
  let wake = () => {};
  const card = panel.closest('.card');
  const inUse = () => card.matches('.awake, :hover, :has(:focus-visible)');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');

  function tick() {
    alpha *= 0.982;
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d2 = Math.max(dx * dx + dy * dy, 36);
        if (d2 > 90000) continue;
        const f = (260 * alpha) / d2;
        a.vx -= dx * f; a.vy -= dy * f;
        b.vx += dx * f; b.vy += dy * f;
      }
    }
    for (const [s, t] of edges) {
      const dx = t.x - s.x, dy = t.y - s.y;
      const d = Math.hypot(dx, dy) || 1;
      const f = ((d - 28) / d) * alpha * 0.5 / Math.min(s.deg, t.deg);
      const share = s.deg / (s.deg + t.deg);
      t.vx -= dx * f * share; t.vy -= dy * f * share;
      s.vx += dx * f * (1 - share); s.vy += dy * f * (1 - share);
    }
    for (const n of nodes) {
      // The two pulls differ so that the cloud takes the panel's shape and fills it.
      n.vx -= n.x * (0.039 / aspect) * alpha;
      n.vy -= n.y * (0.039 * aspect) * alpha;
      n.vx *= 0.6; n.vy *= 0.6;
      if (n === dragged) { n.vx = n.vy = 0; continue; }
      n.x += n.vx; n.y += n.vy;
    }
  }

  function readColours() {
    const css = getComputedStyle(panel);
    const get = (name) => css.getPropertyValue(name).trim();
    const rgb = (name) => get(name).match(/\w\w/g).map((pair) => parseInt(pair, 16));
    colours = {
      groups: [0, 1, 2, 3, 4, 5].map((i) => rgb(`--g${i}`)),
      idle: [0, 1, 2, 3, 4, 5].map((i) => rgb(`--i${i}`)),
      red: rgb('--highlight'),
      edge: get('--line-hover'), near: get('--muted'), accent: get('--highlight'), ink: get('--ink'),
    };
  }

  function fit() {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const n of nodes) {
      x0 = Math.min(x0, n.x); x1 = Math.max(x1, n.x);
      y0 = Math.min(y0, n.y); y1 = Math.max(y1, n.y);
    }
    scale = Math.min((width - 20) / (x1 - x0), (height - 20) / (y1 - y0));
    home = scale;
    tx = width / 2 - ((x0 + x1) / 2) * scale;
    ty = height / 2 - ((y0 + y1) / 2) * scale;
  }

  const label = document.createElement('a');
  label.className = 'graph-label';
  label.rel = 'noopener';
  label.tabIndex = -1;
  label.hidden = true;
  function placeLabel() {
    label.hidden = !hover;
    if (!hover) return;
    label.textContent = hover.title;
    label.href = url(hover);
    label.classList.toggle('tap', hover === picked);
    const x = hover.x * scale + tx, y = hover.y * scale + ty;
    const w = label.offsetWidth, h = label.offsetHeight;
    label.style.left = Math.max(4, Math.min(width - w - 4, x - w / 2)) + 'px';
    label.style.top = (y - h - 12 < 4 ? y + 14 : y - h - 12) + 'px';
  }

  function draw() {
    if (!width || !height) return;
    if (autoFit) fit();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.translate(tx, ty);
    ctx.scale(scale, scale);
    // Dots shrink less than distances when zoomed out, so small screens stay legible.
    const size = Math.max(1, 0.75 / scale);

    ctx.lineWidth = 0.8 / scale;
    ctx.strokeStyle = colours.edge;
    ctx.globalAlpha = hover ? 0.18 : 0.55;
    ctx.beginPath();
    for (const [s, t] of edges) {
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(t.x, t.y);
    }
    ctx.stroke();

    // Between idle and in use. While idle, only the most connected notes are red.
    const mix = (a, b) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * tone))})`;
    const fills = colours.groups.map((c, i) => mix(colours.idle[i], c));
    const hubFills = colours.groups.map((c) => mix(colours.red, c));
    for (const n of nodes) {
      ctx.globalAlpha = !hover || n === hover || hover.near.has(n) ? 1 : 0.25;
      ctx.fillStyle = n === hover ? colours.ink : (hubs.has(n) ? hubFills : fills)[n.g];
      ctx.beginPath();
      const r = n.r * size * (n === hover ? 1.4 : 1);
      ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Titles fade in as the view zooms in, from faint at about twice the fitted size to clear at four times.
    const depth = Math.min(1, Math.max(0, (scale / (home || scale) - 1.8) / 2.2));
    if (depth > 0) {
      // Drawn in screen pixels so the type keeps its size.
      ctx.save();
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.font = '11px "IBM Plex Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = colours.ink;
      for (const n of nodes) {
        const x = n.x * scale + tx, y = n.y * scale + ty + n.r * size * scale + 4;
        if (n === hover || x < -80 || x > width + 80 || y < 0 || y > height) continue;
        ctx.globalAlpha = depth * 0.85 * (!hover || hover.near.has(n) ? 1 : 0.2);
        ctx.fillText(n.title.length > 30 ? `${n.title.slice(0, 29)}…` : n.title, x, y);
      }
      ctx.restore();
    }

    if (hover) {
      ctx.globalAlpha = 1;
      ctx.strokeStyle = colours.near;
      ctx.lineWidth = 1.4 / scale;
      ctx.beginPath();
      for (const n of hover.near) {
        ctx.moveTo(hover.x, hover.y);
        ctx.lineTo(n.x, n.y);
      }
      ctx.stroke();
      ctx.strokeStyle = colours.accent; // red ring on the chosen dot only
      ctx.lineWidth = 2.5 / scale;
      ctx.beginPath();
      ctx.arc(hover.x, hover.y, hover.r * size * 1.4 + 2.5 / scale, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    placeLabel();
  }

  // One animation loop, which stops once the layout has cooled or is off screen.
  function loop(now) {
    frame = 0;
    if (!visible) return;
    const running = alpha > 0.015 && !still.matches;
    if (running) tick();
    const target = inUse() ? 1 : 0;
    const step = still.matches ? 1 : Math.min(50, now - (last || now - 16)) / 250;
    tone = target > tone ? Math.min(target, tone + step) : Math.max(target, tone - step);
    draw();
    last = tone === target ? 0 : now;
    if (running || tone !== target) request();
  }
  function request() {
    if (!frame && visible) frame = requestAnimationFrame(loop);
  }

  const legend = document.createElement('ul');
  legend.className = 'graph-legend';
  legend.setAttribute('aria-hidden', 'true');
  [...top, 'Other'].forEach((name, i) => {
    const item = document.createElement('li');
    const group = i === top.length ? 0 : i + 1;
    item.style.setProperty('--dot', `var(--g${group})`);
    item.style.setProperty('--grey', `var(--i${group})`);
    item.textContent = name.replace(/-Architecture$/, '').replace(/-/g, ' ');
    legend.append(item);
  });

  const url = (n) => 'https://blog.shrestharajat.com/' +
    n.slug.replace(/(^|\/)index$/, '$1').split('/').map(encodeURIComponent).join('/');

  // The same notes without the canvas: the ten with the most links.
  const list = document.querySelector('#top-notes ul');
  const hubs = new Set([...nodes].sort((a, b) => b.deg - a.deg || a.i - b.i).slice(0, 10));
  for (const n of hubs) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = url(n);
    link.rel = 'noopener';
    link.textContent = n.title;
    item.append(link);
    list.append(item);
  }

  const point = (ev) => {
    const box = canvas.getBoundingClientRect();
    return { x: ev.clientX - box.left, y: ev.clientY - box.top };
  };
  function nodeAt(p, touch) {
    let best = null, bestD = Infinity;
    for (const n of nodes) {
      let d = Math.hypot(n.x * scale + tx - p.x, n.y * scale + ty - p.y);
      if (d > Math.max(n.r * Math.max(scale, 0.75) + 3, touch ? 22 : 7)) continue;
      if (touch && n === picked) d -= 8; // a second tap favours the picked dot
      if (d < bestD) { best = n; bestD = d; }
    }
    return best;
  }
  function setHover(n) {
    if (n) wake();
    if (n !== picked) picked = null;
    canvas.style.cursor = n ? 'pointer' : 'grab';
    if (n === hover) return;
    hover = n;
    request();
  }
  function zoom(factor, centre) {
    wake();
    const next = Math.max(0.15, Math.min(6, scale * factor));
    tx = centre.x - ((centre.x - tx) / scale) * next;
    ty = centre.y - ((centre.y - ty) / scale) * next;
    scale = next;
    autoFit = false;
    request();
  }

  const pointers = new Map();
  let press = null;

  canvas.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    const p = point(ev);
    pointers.set(ev.pointerId, p);
    canvas.setPointerCapture(ev.pointerId);
    if (pointers.size > 1) { press = null; dragged = null; return; }
    const touch = ev.pointerType !== 'mouse';
    const node = nodeAt(p, touch);
    press = { start: p, node, moved: false };
    // A finger may be starting a page scroll, so select on release, not now.
    if (!touch) setHover(node);
  });

  canvas.addEventListener('pointermove', (ev) => {
    const p = point(ev);
    const last = pointers.get(ev.pointerId);
    if (!last) {
      if (ev.pointerType === 'mouse') setHover(nodeAt(p, false));
      return;
    }
    pointers.set(ev.pointerId, p);
    if (pointers.size === 2) {
      // Pinch: zoom about the midpoint and pan with it.
      const other = [...pointers].find(([id]) => id !== ev.pointerId)[1];
      const before = Math.hypot(last.x - other.x, last.y - other.y);
      const after = Math.hypot(p.x - other.x, p.y - other.y);
      tx += (p.x - last.x) / 2;
      ty += (p.y - last.y) / 2;
      if (before) zoom(after / before, { x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 });
      return;
    }
    if (!press) return;
    if (!press.moved && Math.hypot(p.x - press.start.x, p.y - press.start.y) < 5) return;
    press.moved = true;
    autoFit = false;
    canvas.style.cursor = 'grabbing';
    if (press.node) {
      dragged = press.node;
      setHover(dragged);
      dragged.x = (p.x - tx) / scale;
      dragged.y = (p.y - ty) / scale;
      if (!still.matches) alpha = Math.max(alpha, 0.25);
    } else {
      tx += p.x - last.x;
      ty += p.y - last.y;
    }
    request();
  });

  function release(ev) {
    const tap = ev.type === 'pointerup' && press && !press.moved;
    const tapped = tap && press.node;
    const touch = ev.pointerType !== 'mouse';
    pointers.delete(ev.pointerId);
    press = null;
    dragged = null;
    // Touch: the first tap selects, a second tap on the same dot opens it.
    if (touch && tap && tapped !== picked) {
      picked = tapped || null;
      if (picked) alpha = 0; // freeze the layout so the dot stays under the finger
      setHover(picked);
      request();
      return;
    }
    if (!tapped) return;
    if (ev.metaKey || ev.ctrlKey) window.open(url(tapped), '_blank', 'noopener');
    else location.assign(url(tapped));
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse' && !pointers.size) setHover(null); });
  canvas.addEventListener('dblclick', (ev) => {
    if (nodeAt(point(ev), false) || picked) return;
    autoFit = true;
    request();
  });
  // A plain wheel scrolls the page. Ctrl or cmd (and trackpad pinch) zooms.
  canvas.addEventListener('wheel', (ev) => {
    if (!ev.ctrlKey && !ev.metaKey) return;
    ev.preventDefault();
    const delta = ev.deltaY * (ev.deltaMode === 1 ? 16 : 1); // some mice report lines
    zoom(Math.exp(-Math.max(-50, Math.min(50, delta)) * 0.01), point(ev));
  }, { passive: false });
  // Safari reports a trackpad pinch as gesture events. A finger pinch also fires
  // them, but the pointer handlers already zoom for that.
  let pinched = 1;
  canvas.addEventListener('gesturestart', (ev) => { ev.preventDefault(); pinched = 1; });
  canvas.addEventListener('gesturechange', (ev) => {
    ev.preventDefault();
    if (!pointers.size) zoom(ev.scale / pinched, point(ev));
    pinched = ev.scale;
  });

  panel.replaceChildren(canvas, legend, label);
  panel.classList.add('ready');
  readColours();
  const shape = () => (canvas.clientWidth && canvas.clientHeight ? canvas.clientWidth / canvas.clientHeight : aspect);
  aspect = shape();

  // Start part-settled, or fully settled when motion is unwelcome.
  for (let i = 0; i < (still.matches ? 260 : 60); i++) tick();

  new ResizeObserver(() => {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    // A new shape (a window resize or turned phone) lets the layout settle into it.
    const next = shape();
    if (Math.abs(next / aspect - 1) > 0.15) {
      aspect = next;
      if (!picked) alpha = Math.max(alpha, 0.4);
      if (still.matches) while (alpha > 0.015) tick();
      request();
    }
    draw();
  }).observe(canvas);
  // The card comes into colour on hover, focus or use; redraw whenever that may have changed.
  wake = wakeOnUse(card);
  for (const type of ['pointerenter', 'pointerleave', 'focusin', 'focusout']) card.addEventListener(type, () => setTimeout(request));
  new MutationObserver(request).observe(card, { attributes: true, attributeFilter: ['class'] });
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    request();
  }).observe(panel);
})();
