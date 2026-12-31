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
    if (ev.button !== 0 || ev.target.closest('a, button')) return;
    // Once the maps are live, a drag on the picture pans them: only the handle moves the divider.
    if (panel.classList.contains('live') && !ev.target.closest('.divider')) return;
    if (ev.target.closest('.divider')) ev.preventDefault();
    touched = true;
    // A second finger is a pinch or a two-finger pan.
    if (active !== null && ev.pointerType === 'touch') live.start();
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
    live.start();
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
  const live = liveMaps(panel, () => active !== null, () => { touched = true; });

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
    panel.dispatchEvent(new Event('overlays'));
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

// Zoom and pan. The pair of pictures above is the first state, and what stays without JavaScript or
// if anything here fails. The first use of the panel loads MapLibre and swaps in two live maps of the
// flood map's own tiles: "after" underneath takes all the gestures, "before" on top follows it and is
// cut at the divider. Nothing is fetched until then.
const MAPLIBRE = 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl'; // as on map.shrestharajat.com
const MAPLIBRE_SRI = {
  css: 'sha384-MinO0mNliZ3vwppuPOUnGa+iq619pfMhLVUXfC4LHwSCvF9H+6P/KO4Q7qBOYV5V',
  js: 'sha384-SYKAG6cglRMN0RVvhNeBY0r3FYKNOJtznwA0v7B5Vp9tr31xAHsZC0DqkQ/pZDmj',
};
const FLOOD = 'https://shrestharajat.github.io/nepal-flood-map/';
// The extent of the static pictures, and the pan limit (the bounds of the "before" imagery, which
// the wider overlay file also covers). From the flood map's data/imagery.json.
const START = [[85.141919, 27.92054], [85.154793, 27.927649]];
const BOUNDS = [[85.12962, 27.9016], [85.17426, 27.95013]];
const SCENES = {
  before: { id: 'pre_legion_20260205', bounds: [85.12962, 27.9016, 85.17426, 27.95013], minzoom: 11, maxzoom: 19 },
  after: { id: 'post_wv02_20260908_ef5510', bounds: [85.05844, 27.82316, 85.22906, 27.96964], minzoom: 10, maxzoom: 17 },
};

function liveMaps(panel, busy, claim) {
  const card = panel.closest('.card');
  const zoom = panel.querySelector('.zoom');
  const hint = card.querySelector('.live-hint');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const queue = []; // button presses made while loading
  let started = false;
  let after = null; // set once the maps are on show

  const element = (name, attrs) => Object.assign(document.createElement(name), attrs);
  const load = (name, attrs) => new Promise((resolve, reject) => {
    const el = element(name, { crossOrigin: 'anonymous', onload: resolve, onerror: reject, ...attrs });
    document.head.append(el);
  });

  async function start() {
    if (started) return;
    started = true;
    claim();
    zoom.setAttribute('aria-busy', 'true'); // shown as "Loading" by the stylesheet
    const maps = [];
    let wrapper;
    const giveUp = () => {
      for (const map of maps.splice(0)) map.remove();
      wrapper?.remove();
      panel.classList.remove('live');
      zoom.hidden = true;
      zoom.removeAttribute('aria-busy');
      hint.hidden = true;
      after = null;
    };
    try {
      for (const href of ['https://unpkg.com', new URL(FLOOD).origin]) {
        document.head.append(element('link', { rel: 'preconnect', href, crossOrigin: 'anonymous' }));
      }
      const overlay = fetch('assets/flood-overlay.geo.json' + COMPARE_VERSION)
        .then((res) => (res.ok ? res.json() : null)).catch(() => null);
      await Promise.all([
        load('link', { rel: 'stylesheet', href: `${MAPLIBRE}.css`, integrity: MAPLIBRE_SRI.css }),
        window.maplibregl ?? load('script', { src: `${MAPLIBRE}.js`, integrity: MAPLIBRE_SRI.js }),
      ]);
      const geo = await overlay;

      wrapper = element('div', { className: 'live-view' });
      const under = element('div', { className: 'live-map live-after' });
      const over = element('div', { className: 'live-map live-before', inert: true });
      wrapper.append(under, over);
      panel.insertBefore(wrapper, panel.querySelector('.tag'));

      // Small tiles on dense screens, so the live picture is as sharp as the static one.
      const tileSize = window.devicePixelRatio >= 1.5 ? 128 : 256;
      const make = (container, scene, options) => {
        const map = new maplibregl.Map({
          container,
          bounds: START,
          minZoom: 12,
          maxZoom: 17, // one level past the "after" tiles
          attributionControl: false, // the credits are on the panel and under it
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          fadeDuration: 0,
          style: {
            version: 8,
            sources: {
              scene: {
                type: 'raster', tileSize, bounds: scene.bounds, minzoom: scene.minzoom, maxzoom: scene.maxzoom,
                tiles: [`${FLOOD}tiles/${scene.id}/{z}/{x}/{y}.webp`],
              },
            },
            layers: [{ id: 'scene', type: 'raster', source: 'scene', paint: { 'raster-fade-duration': 0 } }],
          },
          ...options,
        });
        maps.push(map);
        return map;
      };
      const main = make(under, SCENES.after, { maxBounds: BOUNDS, cooperativeGestures: true });
      const follower = make(over, SCENES.before, { interactive: false });
      main.touchZoomRotate.disableRotation();
      main.keyboard.disableRotation();
      main.getCanvas().setAttribute('aria-label', 'Trisuli Bazar satellite view: arrow keys pan, plus and minus zoom');
      main.on('move', () => follower.jumpTo({ center: main.getCenter(), zoom: main.getZoom() }));
      // The "use two fingers" notice would otherwise be hidden on the left of the divider.
      const notice = under.querySelector('.maplibregl-cooperative-gesture-screen');
      if (notice) wrapper.append(notice);

      await new Promise((resolve, reject) => {
        const timer = setTimeout(reject, 45000); // generous, for slow connections
        let waiting = maps.length;
        for (const map of maps) {
          // A missing tile (404) is not reported as an error; anything else before the swap is.
          map.on('error', (ev) => { if (!after) reject(ev.error); });
          map.once('idle', () => { if (!--waiting) { clearTimeout(timer); resolve(); } });
          map.getCanvas().addEventListener('webglcontextlost', giveUp);
        }
      });
      // Not in the middle of a drag.
      while (busy()) await new Promise((resolve) => setTimeout(resolve, 100));

      if (geo) drawOverlays(panel, card, main, geo);
      grade(card, maps);
      after = main;
      panel.classList.add('live');
      zoom.removeAttribute('aria-busy');

      // Until someone moves it, the view keeps to the pictures' extent as the panel changes size.
      let home = true;
      main.on('movestart', (ev) => { if (ev.originalEvent) home = false; });
      main.on('resize', () => { if (home) main.fitBounds(START, { duration: 0 }); });
      panel.addEventListener('zoomview', (ev) => {
        const options = still.matches ? { duration: 0 } : { duration: 300 };
        home = !ev.detail;
        if (ev.detail) main.easeTo({ zoom: main.getZoom() + ev.detail, ...options });
        else main.fitBounds(START, options);
      });
      for (const detail of queue.splice(0)) panel.dispatchEvent(new CustomEvent('zoomview', { detail }));
    } catch {
      giveUp(); // the static pictures stay
    }
  }

  for (const button of zoom.querySelectorAll('button')) {
    button.addEventListener('click', () => {
      const detail = Number(button.dataset.zoom);
      if (after) panel.dispatchEvent(new CustomEvent('zoomview', { detail }));
      else queue.push(detail);
      start();
    });
  }
  zoom.hidden = false;
  panel.addEventListener('focusin', start);
  // Ctrl or Cmd + scroll asks to zoom the picture, not the page; a plain scroll is left alone.
  panel.addEventListener('wheel', (ev) => {
    if (after || zoom.hidden || !(ev.ctrlKey || ev.metaKey)) return;
    ev.preventDefault();
    start();
  }, { passive: false });
  return { start };
}

// The imagery is grey until the card is hovered, focused or used, like the pictures it replaces.
// Done on the raster layer, not with a CSS filter, so that the overlays stay red while it is.
function grade(card, maps) {
  const paint = () => {
    const idle = !card.matches(':hover, :has(:focus-visible), .awake');
    for (const map of maps) {
      if (!map.style) continue; // removed
      map.setPaintProperty('scene', 'raster-saturation', idle ? -1 : 0);
      map.setPaintProperty('scene', 'raster-contrast', idle ? 0.05 : 0);
    }
    card.dispatchEvent(new Event('regrade'));
  };
  new MutationObserver(paint).observe(card, { attributeFilter: ['class'] });
  for (const type of ['pointerenter', 'pointerleave', 'focusin', 'focusout']) {
    card.addEventListener(type, () => setTimeout(paint));
  }
  paint();
}

// The same layers, order, colours and widths as the SVG overlay, on the "after" map only.
function drawOverlays(panel, card, map, geo) {
  map.addSource('overlay', { type: 'geojson', data: geo, tolerance: 0.2 });
  const coloured = []; // [layer id, paint property, CSS custom property]
  const groups = {};
  const add = (group, id, type, style, paint, colour) => {
    const layout = type === 'line' ? { 'line-cap': 'round', 'line-join': 'round' } : {};
    const shape = { line: ['LineString', 'Polygon'], fill: ['Polygon'], circle: ['Point'] }[type];
    map.addLayer({
      id, type, source: 'overlay', layout, paint,
      filter: ['all', ['==', ['get', 'l'], group], ['==', ['get', 's'], style], ['in', ['geometry-type'], ['literal', shape]]],
    });
    (groups[group] ??= []).push(id);
    if (colour) coloured.push([id, `${type}-color`, colour]);
  };
  const scale = Number(getComputedStyle(card).getPropertyValue('--w')) || 1;
  const casing = 'rgba(0, 0, 0, .55)';
  const line = (group, style, width, under, colour, dash) => {
    for (const [name, w, c] of [['casing', under, null], ['line', width, colour]]) {
      const paint = { 'line-width': w * scale, 'line-color': casing };
      if (dash) paint['line-dasharray'] = dash.map((d) => d / (w * scale));
      add(group, `${group}-${style}-${name}`, 'line', style, paint, c);
    }
  };
  const area = (group, style, width, under, colour, opacity) => {
    add(group, `${group}-${style}-fill`, 'fill', style, { 'fill-opacity': opacity }, colour);
    line(group, style, width, under, colour);
  };
  area('rivers', 'area', 0.6, 1.4, '--river', 0.1);
  line('rivers', 'channel', 0.8, 1.8, '--river');
  line('rivers', 'river', 1.25, 2.4, '--river');
  const roads = [['path', 0.5, 1.2], ['minor', 0.6, 1.3], ['middle', 1, 1.9], ['major', 1.4, 2.4]];
  for (const [style, width, under] of roads) line('roads', `${style}Gone`, width, under, '--road', [2, 4]);
  for (const [style, width, under] of roads) line('roads', style, width, under, '--road', style === 'path' ? [3, 3] : null);
  for (const level of ['damaged', 'destroyed']) area('damage', `${level}Area`, 0.9, 1.9, `--${level}`, 0.16);
  for (const level of ['damaged', 'destroyed']) line('damage', `${level}Line`, 1, 2, `--${level}`);
  for (const level of ['damaged', 'destroyed']) {
    for (const [name, width, colour] of [['casing', 3.8, null], ['dot', 2.5, `--${level}`]]) {
      add('damage', `damage-${level}-${name}`, 'circle', `${level}Point`, { 'circle-radius': (width * scale) / 2, 'circle-color': casing }, colour);
    }
  }

  const recolour = () => {
    if (!map.style) return;
    const css = getComputedStyle(card);
    for (const [id, property, name] of coloured) map.setPaintProperty(id, property, css.getPropertyValue(name).trim());
  };
  const visibility = () => {
    if (!map.style) return;
    for (const button of card.querySelectorAll('#overlay-controls button')) {
      const value = button.getAttribute('aria-pressed') === 'true' ? 'visible' : 'none';
      for (const id of groups[button.dataset.layer] ?? []) map.setLayoutProperty(id, 'visibility', value);
    }
  };
  card.addEventListener('regrade', recolour);
  panel.addEventListener('overlays', visibility);
  recolour();
  visibility();
}
