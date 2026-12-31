// Builds assets/flood-overlay.json: damage, roads and rivers over the Trisuli Bazar slider.
// Usage: node scripts/build-flood-overlay.mjs   (needs GDAL's ogr2ogr, for the road tiles)
//
// Data: Humanitarian OpenStreetMap Team flood-area export (HDX hot_flood_npl, 3 Oct 2026
// snapshot), as published in the flood map's repository. OpenStreetMap contributors, ODbL 1.0.
// The output is a derived database under the same licence.
//
// Georeferencing: assets/shots/trisuli-*.webp are a 1:1 cut of the flood map's zoom-17 Web
// Mercator imagery tiles (pre_legion_20260205 and post_wv02_20260908_ef5510), with the top
// left corner at world pixel CROP.x, CROP.y. The -800 files are the same cut scaled down.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CROP = { z: 17, x: 24713018, y: 14064516, w: 1200, h: 750 };
const SITE = 'https://shrestharajat.github.io/nepal-flood-map/data/hdx';
const DAMAGE = 'hot_flood_npl/destroyed_features_osm.geojson';
const WATER = 'hot_flood_npl/waterways_osm.geojson';
const ROADS = 'tiles/hot_flood_npl'; // layer roads_osm; these tiles keep highway and status
const ROAD_ZOOM = 15;
const OUT = new URL('../assets/flood-overlay.json', import.meta.url);

const WORLD = 256 * 2 ** CROP.z;
const project = ([lon, lat]) => [
  ((lon + 180) / 360) * WORLD - CROP.x,
  ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * WORLD - CROP.y,
];
const unproject = (x, y) => [
  ((x + CROP.x) / WORLD) * 360 - 180,
  (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + CROP.y)) / WORLD))) * 180) / Math.PI,
];
const [west, north] = unproject(0, 0);
const [east, south] = unproject(CROP.w, CROP.h);

const get = async (path) => {
  const res = await fetch(`${SITE}/${path}`);
  if (!res.ok) throw new Error(`${res.status} ${path}`);
  return Buffer.from(await res.arrayBuffer());
};

// Clipping, to a frame slightly larger than the image so that cut ends stay out of sight.
const M = 8;
const EDGES = [[0, -M, 1], [0, CROP.w + M, -1], [1, -M, 1], [1, CROP.h + M, -1]];
const inside = (p, [axis, at, sign]) => (p[axis] - at) * sign >= 0;
const cross = (a, b, [axis, at]) => {
  const t = (at - a[axis]) / (b[axis] - a[axis]);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
};
function clipRing(ring) {
  for (const edge of EDGES) {
    const out = [];
    ring.forEach((b, i) => {
      const a = ring.at(i - 1);
      if (inside(b, edge)) {
        if (!inside(a, edge)) out.push(cross(a, b, edge));
        out.push(b);
      } else if (inside(a, edge)) out.push(cross(a, b, edge));
    });
    ring = out;
  }
  return ring;
}
function clipLine(line) {
  let parts = [line];
  for (const edge of EDGES) {
    const next = [];
    for (const part of parts) {
      let run = [];
      part.forEach((b, i) => {
        const a = part[i - 1];
        if (a && inside(a, edge) !== inside(b, edge)) run.push(cross(a, b, edge));
        if (inside(b, edge)) run.push(b);
        else if (run.length) { next.push(run); run = []; }
      });
      if (run.length) next.push(run);
    }
    parts = next;
  }
  return parts.filter((p) => p.length > 1);
}

// Douglas-Peucker, in image pixels.
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts.at(-1)];
  const dx = b[0] - a[0], dy = b[1] - a[1];
  let far = 0, max = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = [pts[i][0] - a[0], pts[i][1] - a[1]];
    const t = dx || dy ? Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy))) : 0;
    const d = Math.hypot(px - t * dx, py - t * dy);
    if (d > max) { max = d; far = i; }
  }
  if (max <= tol) return [a, b];
  return [...simplify(pts.slice(0, far + 1), tol).slice(0, -1), ...simplify(pts.slice(far), tol)];
}

// SVG path data with whole-pixel relative steps.
function path(pts, close) {
  const p = pts.map(([x, y]) => [Math.round(x), Math.round(y)])
    .filter((q, i, all) => !i || q[0] !== all[i - 1][0] || q[1] !== all[i - 1][1]);
  if (close && p.length > 1 && p[0].join() === p.at(-1).join()) p.pop();
  if (p.length < (close ? 3 : 2)) return '';
  const steps = p.slice(1).map((q, i) => `${q[0] - p[i][0]} ${q[1] - p[i][1]}`).join(' ');
  return `M${p[0].join(' ')}l${steps}${close ? 'z' : ''}`.replace(/ -/g, '-');
}
const linePath = (coords) => clipLine(coords.map(project)).map((l) => path(simplify(l, 1.2), false)).join('');
function ringPath(coords) {
  const ring = clipRing(coords.map(project));
  if (ring.length < 3) return '';
  // Simplify a closed ring as two halves, so that it cannot collapse onto one point.
  const half = ring.length >> 1;
  return path([...simplify(ring.slice(0, half + 1), 1.2), ...simplify([...ring.slice(half), ring[0]], 1.2).slice(1)], true);
}
const visible = ([x, y]) => x >= 0 && x <= CROP.w && y >= 0 && y <= CROP.h;

const layers = {};
const counts = {};
// Adds one feature to layers[layer][style]. Closed lines become areas when `areas` is set.
function add(layer, style, geometry, areas) {
  const { type, coordinates: c } = geometry;
  let d = '';
  if (type === 'Point') {
    const p = project(c);
    if (visible(p)) d = `M${Math.round(p[0])} ${Math.round(p[1])}h0`;
  } else if (type === 'LineString') {
    const closed = c.length > 3 && c[0].join() === c.at(-1).join();
    d = areas && closed ? ringPath(c) : linePath(c);
  } else if (type === 'Polygon') d = c.map(ringPath).join('');
  else { // Multi*
    for (const part of c) add(layer, style, { type: type.slice(5), coordinates: part }, areas);
    return;
  }
  if (!d) return;
  layers[layer] ??= {};
  layers[layer][style] = (layers[layer][style] ?? '') + d;
  const key = `${layer}.${style}`;
  counts[key] = (counts[key] ?? 0) + 1;
}

// Rivers: open water, excluding what runs underground or is a structure.
for (const f of JSON.parse(await get(WATER)).features) {
  const p = f.properties;
  if (p.tunnel || p.waterway === 'dam' || p.waterway === 'weir' || f.geometry.type === 'Point') continue;
  const isArea = f.geometry.type.endsWith('Polygon') || p.natural_class === 'water';
  if (isArea) add('rivers', 'area', f.geometry, true);
  else add('rivers', p.waterway === 'river' ? 'river' : 'channel', f.geometry, false);
}

// Damage: built things only (buildings, roads, bridges, amenities and other structures).
// Land cover marked as destroyed is left out, as it would blanket the imagery.
for (const f of JSON.parse(await get(DAMAGE)).features) {
  const p = f.properties;
  if (p.feature_type === 'natural' || p.feature_type === 'land use') continue;
  const level = String(p.status).toLowerCase();
  if (level !== 'destroyed' && level !== 'damaged') continue;
  const line = p.feature_type === 'road' || p.feature_type === 'bridge';
  const g = f.geometry;
  if (g.type === 'Point') add('damage', `${level}Point`, g, false);
  else add('damage', `${level}${line ? 'Line' : 'Area'}`, g, !line);
}

// Roads: decoded from the vector tiles, each tile cut to its own bounds to avoid repeats.
const tile = (lon, lat) => [
  Math.floor(((lon + 180) / 360) * 2 ** ROAD_ZOOM),
  Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** ROAD_ZOOM),
];
const [tx0, ty0] = tile(west, north);
const [tx1, ty1] = tile(east, south);
const HALF = 20037508.342789244;
const span = (2 * HALF) / 2 ** ROAD_ZOOM;
const work = mkdtempSync(join(tmpdir(), 'flood-overlay-'));
const roadClass = (h) =>
  /^(motorway|trunk|primary)/.test(h) ? 'major'
    : /^(secondary|tertiary)/.test(h) ? 'middle'
      : /^(track|path|footway|steps|cycleway|bridleway|pedestrian)/.test(h) ? 'path'
        : 'minor';
try {
  for (let x = tx0; x <= tx1; x++) {
    for (let y = ty0; y <= ty1; y++) {
      // ogr2ogr reads the tile address from the .../z/x/y.pbf path.
      const dir = join(work, String(ROAD_ZOOM), String(x));
      mkdirSync(dir, { recursive: true });
      const file = join(dir, `${y}.pbf`);
      writeFileSync(file, await get(`${ROADS}/${ROAD_ZOOM}/${x}/${y}.pbf`));
      const [left, top] = [-HALF + x * span, HALF - y * span];
      const out = join(work, `${x}-${y}.geojson`);
      execFileSync('ogr2ogr', ['-f', 'GeoJSON', out, file, 'roads_osm', '-t_srs', 'EPSG:4326',
        '-clipsrc', left, top - span, left + span, top].map(String), { stdio: ['ignore', 'ignore', 'inherit'] });
      for (const f of JSON.parse(readFileSync(out)).features) {
        const cls = roadClass(f.properties.highway ?? '');
        const gone = String(f.properties.status).toLowerCase() === 'destroyed';
        add('roads', gone ? `${cls}Gone` : cls, f.geometry, false);
      }
    }
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

const json = JSON.stringify({
  licence: 'ODbL 1.0',
  attribution: '© Humanitarian OpenStreetMap Team, OpenStreetMap contributors (ODbL)',
  source: 'https://data.humdata.org/dataset/hot_flood_npl',
  size: [CROP.w, CROP.h],
  bbox: [west, south, east, north].map((v) => Number(v.toFixed(6))),
  ...layers,
});
writeFileSync(OUT, json + '\n');
console.log('bbox W S E N', west, south, east, north);
console.log(counts);
console.log(`${OUT.pathname}: ${json.length} bytes`);
