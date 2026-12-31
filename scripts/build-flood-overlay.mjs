// Builds assets/flood-overlay.json: damage, roads and rivers over the Trisuli Bazar slider.
// Usage: node scripts/build-flood-overlay.mjs   (needs GDAL's ogr2ogr, for the road tiles)
//
// Data: Humanitarian OpenStreetMap Team flood-area export (HDX hot_flood_npl, 3 Oct 2026
// snapshot), as published in the flood map's repository. OpenStreetMap contributors, ODbL 1.0.
// The output is a derived database under the same licence.
//
// Two files come out: flood-overlay.json, in the images' pixels, for the static slider; and
// flood-overlay.geo.json, in longitude and latitude, for the live maps, over the wider WIDE area.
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
// The pan limit of the live maps: the bounds of the "before" imagery (BOUNDS in compare.js).
const WIDE = [85.12962, 27.9016, 85.17426, 27.95013]; // W S E N
const OUT = new URL('../assets/flood-overlay.json', import.meta.url);
const GEO_OUT = new URL('../assets/flood-overlay.geo.json', import.meta.url);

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

const get = async (path, optional) => {
  const res = await fetch(`${SITE}/${path}`);
  if (optional && res.status === 404) return null;
  if (!res.ok) throw new Error(`${res.status} ${path}`);
  return Buffer.from(await res.arrayBuffer());
};

// Clipping, to a frame slightly larger than the image so that cut ends stay out of sight.
const M = 8;
const frame = (x0, y0, x1, y1) => [[0, x0, 1], [0, x1, -1], [1, y0, 1], [1, y1, -1]];
const EDGES = frame(-M, -M, CROP.w + M, CROP.h + M);
const [wideLeft, wideBottom] = project([WIDE[0], WIDE[1]]);
const [wideRight, wideTop] = project([WIDE[2], WIDE[3]]);
const WIDE_EDGES = frame(wideLeft, wideTop, wideRight, wideBottom);
const inside = (p, [axis, at, sign]) => (p[axis] - at) * sign >= 0;
const cross = (a, b, [axis, at]) => {
  const t = (at - a[axis]) / (b[axis] - a[axis]);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
};
function clipRing(ring, edges) {
  for (const edge of edges) {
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
function clipLine(line, edges) {
  let parts = [line];
  for (const edge of edges) {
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
// Clipped and simplified pixel points of a line's parts, or of a ring. The tolerance is in image
// pixels (about 1 m each); the wider file is coarser, to keep it under 150 KB.
const TOL = 1.2;
const WIDE_TOL = 4;
const lineParts = (coords, edges, tol) => clipLine(coords.map(project), edges).map((l) => simplify(l, tol));
function ringPoints(coords, edges, tol) {
  const ring = clipRing(coords.map(project), edges);
  if (ring.length < 3) return [];
  // Simplify a closed ring as two halves, so that it cannot collapse onto one point.
  const half = ring.length >> 1;
  return [...simplify(ring.slice(0, half + 1), tol), ...simplify([...ring.slice(half), ring[0]], tol).slice(1)];
}
const linePath = (coords) => lineParts(coords, EDGES, TOL).map((l) => path(l, false)).join('');
const ringPath = (coords) => path(ringPoints(coords, EDGES, TOL), true);
const visible = ([x, y]) => x >= 0 && x <= CROP.w && y >= 0 && y <= CROP.h;

// Back to longitude and latitude, to 5 decimals (about a metre).
const lonLat = (p) => unproject(...p).map((v) => Number(v.toFixed(5)));
const geoRing = (coords) => {
  const ring = ringPoints(coords, WIDE_EDGES, WIDE_TOL).map(lonLat);
  return ring.length > 2 ? [...ring, ring[0]] : null;
};
const wide = {}; // "layer style Type" -> coordinates of one Multi* geometry
function addWide(layer, style, type, parts) {
  if (parts.length) (wide[`${layer} ${style} ${type}`] ??= []).push(...parts);
}

const layers = {};
const counts = {};
// Adds one feature to layers[layer][style] and to `wide`. Closed lines become areas when `areas` is set.
function add(layer, style, geometry, areas) {
  const { type, coordinates: c } = geometry;
  let d = '';
  if (type === 'Point') {
    const p = project(c);
    if (visible(p)) d = `M${Math.round(p[0])} ${Math.round(p[1])}h0`;
    if (WIDE_EDGES.every((edge) => inside(p, edge))) addWide(layer, style, 'MultiPoint', [lonLat(p)]);
  } else if (type === 'LineString' && !(areas && c.length > 3 && c[0].join() === c.at(-1).join())) {
    d = linePath(c);
    addWide(layer, style, 'MultiLineString', lineParts(c, WIDE_EDGES, WIDE_TOL).map((l) => l.map(lonLat)));
  } else if (type === 'LineString' || type === 'Polygon') {
    const rings = type === 'Polygon' ? c : [c];
    d = rings.map(ringPath).join('');
    const geo = rings.map(geoRing);
    if (geo[0]) addWide(layer, style, 'MultiPolygon', [geo.filter(Boolean)]);
  } else { // Multi*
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
const [tx0, ty0] = tile(WIDE[0], WIDE[3]);
const [tx1, ty1] = tile(WIDE[2], WIDE[1]);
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
      const pbf = await get(`${ROADS}/${ROAD_ZOOM}/${x}/${y}.pbf`, true); // no tile: no roads there
      if (!pbf) { console.log('no road tile', x, y); continue; }
      writeFileSync(file, pbf);
      // A tile with no roads in it has no such layer, which ogr2ogr treats as an error.
      if (!execFileSync('ogrinfo', ['-q', file], { encoding: 'utf8' }).includes('roads_osm')) continue;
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

const geo = JSON.stringify({
  type: 'FeatureCollection',
  licence: 'ODbL 1.0',
  attribution: '© Humanitarian OpenStreetMap Team, OpenStreetMap contributors (ODbL)',
  source: 'https://data.humdata.org/dataset/hot_flood_npl',
  bbox: WIDE,
  features: Object.entries(wide).map(([key, coordinates]) => {
    const [l, style, type] = key.split(' ');
    return { type: 'Feature', properties: { l, s: style }, geometry: { type, coordinates } };
  }),
});
writeFileSync(GEO_OUT, geo + '\n');
console.log(`${GEO_OUT.pathname}: ${Buffer.byteLength(geo)} bytes`);
