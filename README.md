# shrestharajat.com

Static hub page. No framework, no build step. Preview: `python3 -m http.server`.

**Add a project:** copy one `<li>` in the `projects` list in `index.html`. For a screenshot, put a 16:10 WebP (about 800px wide) in `assets/shots/` and give the `<img>` a useful `alt`. Give repeated link text such as "Code" an `aria-label` with the project name.

**Refresh the blog graph:** `node scripts/build-graph.mjs` rewrites `assets/graph.json` (titles and links only) from the live blog.

**Flood imagery:** `assets/shots/trisuli-*.webp` are crops of Vantor scenes (the `-800` files are the same crops scaled down), CC BY-NC 4.0 (non-commercial use only; keep the credit).

**Social preview and touch icon:** edit `assets/og/*.html`, then run `scripts/render-images.sh`.

**Static drawings:** `assets/map-lines.svg` and `assets/contours.svg` (the no-JavaScript backdrop) come from `node scripts/build-fallbacks.mjs`; rerun it after changing colours.

**Map goes live:** set `MAP_LIVE = true` in `main.js` (removes the badge, embeds the map).

**Deploy (GitHub Pages):**
1. First move the blog to `blog.shrestharajat.com`; it currently holds the apex, and `404.html` redirects there.
2. Push to a repo, then Settings > Pages > deploy from `main`, root.
3. Set the custom domain to `shrestharajat.com` and enforce HTTPS.
