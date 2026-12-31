# shrestharajat.com

Static hub page on GitHub Pages. No framework, no build step. Preview: `python3 -m http.server`.

**Add a project:** copy one `<li>` in the `projects` list in `index.html`. For a screenshot, put a 16:10 WebP (about 800px wide) in `assets/shots/` and give the `<img>` a useful `alt`. Give repeated link text such as "Code" an `aria-label` with the project name.

**Headline:** one of several, picked on each load and never the same twice running (click it for the next). Add or remove `[first sentence, second sentence]` pairs in the list marked HEADLINES in `index.html`. Keep new ones no longer than the longest there, or check the `.lede` `min-height` in `styles.css`. The first is the default without JavaScript: it is also in the paragraph above the list and in `assets/og/og.html` (after changing that one, run `scripts/render-images.sh`).

**Milestones:** the list marked MILESTONES in `index.html`, oldest first. Each has a year and a kind tag (Role, Education, Certification, Project, Trek). Certification entries link to their Credly badge and use its name and issue date.

**After changing CSS, JS, `graph.json` or `flood-overlay*.json`:** bump the `?v=` value in `index.html` and `404.html` so browsers fetch the new files.

**Refresh the blog graph:** `node scripts/build-graph.mjs` rewrites `assets/graph.json` (titles and links only) and `assets/blog-paths.js` (the old addresses `404.html` forwards to the blog).

**Static drawings:** `node scripts/build-fallbacks.mjs` rewrites `assets/map-lines.svg` and `assets/contours.svg` (the no-JavaScript backdrop). Rerun it after changing colours.

**Social preview and touch icon:** edit `assets/og/*.html`, then run `scripts/render-images.sh`. `favicon.ico` (16, 32, 48px) is a raster copy of the inline SVG icon in `index.html`; remake it if that changes.

**Featured cards** ("Start here"), in page order: the blog is the wide lead card (`.card-lead`: the note graph beside a large heading), then the flood map and the map side by side; on narrow screens they stack in that order.

**Map card:** the panel is an iframe of `https://map.shrestharajat.com/?embed=1&view=uk` over `assets/map-lines.svg`, and the text below links to the map. The embed uses cooperative gestures (Ctrl/Cmd + scroll to zoom, two fingers to move), so the page still scrolls over it; keep that in the map project. The drawing shows while loading, without JavaScript, and if the map cannot be reached. The UK, London and Kathmandu buttons send `{ type: 'view', to }` to a map that has posted `{ type: 'map-ready', views }`, and otherwise reload the frame with `?view=`; the table of view names is `MAP_VIEWS` in `main.js`. The live map is grey until the card is hovered, focused or used (`wakeOnUse` in `main.js`, with `.wakes` on the card and `.mutes` on the picture). The note graph follows the same rule but draws its own two palettes (`--i*` idle greys with the ten most connected notes in red, `--g*` one hue per folder), set in `styles.css`. The flood card does the same: grey imagery with the damage overlay in reds while idle, true colours in use (on the live maps the grey is raster paint, so the overlays are not greyed with it). The project thumbnails share the grey (`--idle`) and colour on hover.

To try the card against a local copy of the map, open the local preview with `?map=http://localhost:1234` (ignored on the live site).

**Flood imagery:** `assets/shots/trisuli-*.webp` are crops of Vantor scenes (the `-800` files are the same crops scaled down), CC BY-NC 4.0: non-commercial use only; keep the credit. They are a 1:1 cut of the flood map's zoom-17 tiles (world pixel 24713018, 14064516, 1200 x 750).

**Flood zoom and pan:** the first use of the flood panel (a click or tap, focus, a zoom button, or Ctrl/Cmd + scroll) loads MapLibre GL JS from unpkg.com and swaps the static pair for two live maps of the flood map's own tiles (`liveMaps` in `compare.js`). Until then nothing extra is fetched; if the library or tiles fail, the static pair stays. It depends on two other hosts: unpkg.com (which sees the visitor's IP address) and the flood map's GitHub Pages site, which carries the tile traffic. The version is pinned with integrity hashes, matching map.shrestharajat.com. To bump it, change `MAPLIBRE` and both hashes in `MAPLIBRE_SRI` (`curl -sL <url> | openssl dgst -sha384 -binary | openssl base64 -A`, prefixed `sha384-`); 6.x has no plain-script build, so moving there needs a module import. If the scenes change, update `SCENES`, `START` and `BOUNDS` there and `WIDE` in the overlay script, and replace the static images.

**Flood overlays:** `node scripts/build-flood-overlay.mjs` (needs GDAL) rewrites `assets/flood-overlay.json`, the damage, road and river paths drawn over the "after" side of the slider, in the images' pixels, and `assets/flood-overlay.geo.json`, the same in longitude and latitude over the wider pan area of the live maps (simplified to stay under 150 KB). It reads the flood map's published HOT/HDX data (OpenStreetMap contributors, ODbL, so the output is ODbL too; keep the credit). After rerunning it, bump `?v=` (the data is fetched with the same value as `compare.js`).

**Old blog addresses:** `node scripts/build-redirects.mjs` writes a small redirect page at each address the blog used to have on this domain (notes, folder listings, tags), and lists them in `scripts/redirects-manifest.json`. Rerun it after adding, renaming or removing notes, then commit the result. Don't edit the stubs or add them to `sitemap.xml`. If DNS fails locally, save the blog's `sitemap.xml` and `static/contentIndex.json` and pass them with `--sitemap` and `--content-index`.
