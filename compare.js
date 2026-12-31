'use strict';

// Same ?v= as this script's own URL, so the overlay data is refreshed with the code.
const COMPARE_VERSION = document.currentScript ? new URL(document.currentScript.src).search : '';

// Before/after swipe. --pos is the share of the frame, from the left, showing "before".
(() => {
  const panel = document.getElementById('compare');
  if (!panel) return;
  const range = panel.querySelector('input');
  let touched = false;

  function set(value) {
    const pos = Math.max(0, Math.min(100, value));
    panel.style.setProperty('--pos', pos + '%');
    range.value = Math.round(pos);
    range.setAttribute('aria-valuetext', `Showing ${Math.round(pos)}% before the flood, ${100 - Math.round(pos)}% after`);
  }
  const fromPointer = (ev) => {
    const box = panel.getBoundingClientRect();
    set(((ev.clientX - box.left) / box.width) * 100);
  };

  let active = null;
  let start = null; // where a finger landed, until its direction is clear
  panel.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 || ev.target.closest('a')) return;
    touched = true;
    active = ev.pointerId;
    panel.setPointerCapture(active);
    // A finger may be starting a page scroll, so wait for movement or a tap.
    start = ev.pointerType === 'touch' ? { x: ev.clientX, y: ev.clientY } : null;
    if (!start) fromPointer(ev);
  });
  panel.addEventListener('pointermove', (ev) => {
    if (ev.pointerId !== active) return;
    if (start) {
      const dx = Math.abs(ev.clientX - start.x);
      if (dx < 6 || dx < Math.abs(ev.clientY - start.y)) return;
      start = null;
    }
    fromPointer(ev);
  });
  panel.addEventListener('pointerup', (ev) => {
    if (ev.pointerId !== active) return;
    fromPointer(ev);
    active = null;
  });
  panel.addEventListener('pointercancel', () => { active = null; });
  range.addEventListener('input', () => { touched = true; set(Number(range.value)); });
  range.addEventListener('focus', () => { touched = true; });
  // Arrow keys move in steps of 5; Home and End go to either end.
  const steps = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5, PageDown: -20, PageUp: 20, Home: -100, End: 100 };
  range.addEventListener('keydown', (ev) => {
    if (!(ev.key in steps) || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    ev.preventDefault();
    touched = true;
    set(Number(range.value) + steps[ev.key]);
  });

  panel.classList.add('ready');
  set(50);
  overlays(panel);

  // One gentle nudge when first seen, to show that the divider moves.
  if (!window.IntersectionObserver || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const seen = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    seen.disconnect();
    let start;
    const step = (now) => {
      if (touched) return;
      start ??= now;
      const t = Math.min(1, (now - start) / 1400);
      set(50 + Math.sin(t * Math.PI * 2) * 9 * (1 - t / 2));
      if (t < 1) requestAnimationFrame(step);
      else set(50);
    };
    setTimeout(() => requestAnimationFrame(step), 500);
  }, { threshold: 0.7 });
  seen.observe(panel);
})();

// Damage, roads and rivers over the "after" side, from scripts/build-flood-overlay.mjs.
// Path data is in the images' own pixels; "slice" crops it the way object-fit: cover crops them.
async function overlays(panel) {
  const controls = document.getElementById('overlay-controls');
  if (!controls) return;
  let data;
  try {
    const res = await fetch('assets/flood-overlay.json' + COMPARE_VERSION);
    if (!res.ok) return;
    data = await res.json();
  } catch {
    return;
  }
  const make = (name, attrs) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    return el;
  };
  const svg = make('svg', { class: 'overlay', viewBox: `0 0 ${data.size.join(' ')}`, preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': 'true' });
  // Bottom to top, both for layers and for the styles within one.
  const order = {
    rivers: ['area', 'channel', 'river'],
    roads: ['pathGone', 'minorGone', 'middleGone', 'majorGone', 'path', 'minor', 'middle', 'major'],
    damage: ['damagedArea', 'destroyedArea', 'damagedLine', 'destroyedLine', 'damagedPoint', 'destroyedPoint'],
  };
  for (const [layer, styles] of Object.entries(order)) {
    const group = make('g', { class: layer });
    const present = styles.filter((style) => data[layer]?.[style]);
    // All the dark casings first, so that they never cut across a neighbour's colour.
    for (const style of present) group.append(make('path', { class: `casing ${style}`, d: data[layer][style] }));
    for (const style of present) group.append(make('path', { class: style, d: data[layer][style] }));
    svg.append(group);
  }
  panel.insertBefore(svg, panel.querySelector('.tag'));

  const buttons = controls.querySelectorAll('button');
  const show = () => {
    for (const button of buttons) {
      const on = button.getAttribute('aria-pressed') === 'true';
      svg.querySelector('.' + button.dataset.layer).toggleAttribute('hidden', !on);
      if (button.dataset.layer === 'damage') controls.querySelector('.legend').hidden = !on;
      if (button.dataset.layer === 'rivers') controls.querySelector('.river-note').hidden = !on;
    }
  };
  for (const button of buttons) {
    button.addEventListener('click', () => {
      button.setAttribute('aria-pressed', String(button.getAttribute('aria-pressed') !== 'true'));
      show();
    });
  }
  show();
  controls.hidden = false;
}
